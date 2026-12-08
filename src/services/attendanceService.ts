import { database } from '../database/database'
import type {
  AttendanceCorrection,
  AttendanceCorrectionValues,
  AttendanceReviewFlag,
  AttendanceSession,
  BreakDeductionMode,
  BreakReviewFlag,
  EntityId,
} from '../types/domain'
import { withAttendanceWriteLock } from '../utils/attendanceTabCoordinator'
import { getLocalDateKey, parseInstant, toISOString } from '../utils/dateTime'
import { roundToSummaryMinutes, selectSessionDurations } from '../utils/sessionDuration'
import { checkAttendanceIntervalConflict } from './attendanceValidationService'
export { formatElapsedDuration, selectDuration } from '../utils/attendanceDuration'

export interface TimeInInput {
  profileId: EntityId
  timezone: string
  capturedAt?: number | Date
  breakDeductionMode?: BreakDeductionMode
  configuredBreakMinutes?: number
}

export interface TimeOutInput {
  profileId: EntityId
  capturedAt?: number | Date
  openBreakResolution?: 'end-at-time-out' | 'review'
}

async function findActiveSession(profileId: EntityId) {
  return database.attendanceSessions
    .where('profileId')
    .equals(profileId)
    .filter((session) => session.status === 'in-progress')
    .first()
}

function appendFlag(flags: AttendanceReviewFlag[] | undefined, flag: AttendanceReviewFlag) {
  return flags?.includes(flag) ? flags : [...(flags ?? []), flag]
}

export async function getActiveSession(profileId: EntityId) {
  return findActiveSession(profileId)
}

export async function timeIn({
  profileId,
  timezone,
  capturedAt = Date.now(),
  breakDeductionMode = 'tracked',
  configuredBreakMinutes = 0,
}: TimeInInput) {
  const instant = capturedAt instanceof Date ? capturedAt.getTime() : capturedAt
  const timeInValue = toISOString(instant)
  const workDate = getLocalDateKey(instant, timezone)

  return withAttendanceWriteLock('time-in', () =>
    database.transaction('rw', database.attendanceSessions, async () => {
      const existing = await findActiveSession(profileId)
      if (existing) return { session: existing, created: false } as const

      const session: AttendanceSession = {
        id: crypto.randomUUID(),
        profileId,
        workDate,
        timeIn: timeInValue,
        breakMinutes: breakDeductionMode === 'configured' ? Math.max(0, configuredBreakMinutes) : 0,
        status: 'in-progress',
        source: 'timer',
        entryMethod: 'timer',
        isAdjusted: false,
        reviewFlags: [],
        breakDeductionMode,
        createdAt: timeInValue,
        updatedAt: timeInValue,
      }
      await database.attendanceSessions.add(session)
      return { session, created: true } as const
    }),
  )
}

export async function timeOut({ profileId, capturedAt = Date.now(), openBreakResolution }: TimeOutInput) {
  const capturedValue = toISOString(capturedAt)
  const capturedMilliseconds = parseInstant(capturedValue)!

  return withAttendanceWriteLock('time-out', () =>
    database.transaction('rw', database.attendanceSessions, database.breakEvents, async () => {
    const active = await findActiveSession(profileId)
    if (!active) return { session: null, completed: false, requiresBreakResolution: false } as const

    const openBreak = await database.breakEvents
      .where('[attendanceSessionId+status]')
      .equals([active.id, 'open'])
      .first()
    if (openBreak && !openBreakResolution) {
      return { session: active, completed: false, requiresBreakResolution: true } as const
    }

    if (openBreak) {
      let breakReviewFlags = openBreak.reviewFlags
      if (openBreakResolution === 'end-at-time-out') {
        const breakStart = parseInstant(openBreak.startTime)
        const flag: BreakReviewFlag = 'end-before-start'
        if (breakStart === null || capturedMilliseconds < breakStart) {
          breakReviewFlags = breakReviewFlags?.includes(flag) ? breakReviewFlags : [...(breakReviewFlags ?? []), flag]
        }
        await database.breakEvents.put({
          ...openBreak,
          endTime: capturedValue,
          status: 'closed',
          reviewFlags: breakReviewFlags,
        })
      } else {
        const flag: BreakReviewFlag = 'missing-end-time'
        breakReviewFlags = breakReviewFlags?.includes(flag) ? breakReviewFlags : [...(breakReviewFlags ?? []), flag]
        await database.breakEvents.put({
          ...openBreak,
          status: 'closed',
          reviewFlags: breakReviewFlags,
        })
      }
    }

    const timeInMilliseconds = parseInstant(active.timeIn)
    let reviewFlags = active.reviewFlags
    if (timeInMilliseconds === null) reviewFlags = appendFlag(reviewFlags, 'invalid-timestamp')
    else if (capturedMilliseconds < timeInMilliseconds) {
      reviewFlags = appendFlag(reviewFlags, 'time-out-before-time-in')
    }

    const completed: AttendanceSession = {
      ...active,
      timeOut: capturedValue,
      status: 'completed',
      reviewFlags,
      updatedAt: capturedValue,
    }
    await database.attendanceSessions.put(completed)
    return { session: completed, completed: true, requiresBreakResolution: false } as const
  }),
  )
}

export interface RecoverSessionInput {
  sessionId: EntityId
  profileId: EntityId
  timeOutIso: string
  breakMinutes: number
  reason: string
  actorLabel: string
  timezone: string
  clientRequestId?: string
  timeFormat?: '12-hour' | '24-hour'
}

export class SessionRecoveryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SessionRecoveryError'
  }
}

/**
 * Recovers an unfinished active session by preserving the original captured
 * Time In, recording a user-confirmed historical Time Out, validating against
 * overlaps, and appending a session-recovery entry to attendanceCorrections.
 */
export async function recoverUnfinishedSession(input: RecoverSessionInput) {
  const trimmedReason = input.reason.trim()
  if (trimmedReason.length < 3) {
    throw new SessionRecoveryError('Enter a short reason (at least 3 characters) for this recovery.')
  }
  const timeOutMs = parseInstant(input.timeOutIso)
  const now = Date.now()
  if (timeOutMs === null) {
    throw new SessionRecoveryError('Enter a valid Time Out date and time.')
  }
  if (timeOutMs > now) {
    throw new SessionRecoveryError('Recovered Time Out cannot be in the future.')
  }
  if (!Number.isInteger(input.breakMinutes) || input.breakMinutes < 0) {
    throw new SessionRecoveryError('Unpaid break must be a whole number of 0 or more minutes.')
  }

  return withAttendanceWriteLock('session-recovery', () =>
    database.transaction(
      'rw',
      database.attendanceSessions,
      database.breakEvents,
      database.attendanceCorrections,
      async () => {
        if (input.clientRequestId) {
          const existingCorrection = await database.attendanceCorrections
            .where('clientRequestId')
            .equals(input.clientRequestId)
            .first()
          if (existingCorrection) {
            const existingSession = await database.attendanceSessions.get(input.sessionId)
            if (existingSession) {
              return { session: existingSession, deduplicated: true } as const
            }
          }
        }

        const session = await database.attendanceSessions.get(input.sessionId)
        if (!session || session.profileId !== input.profileId) {
          throw new SessionRecoveryError('The active work session could not be found.')
        }
        if (session.status !== 'in-progress') {
          throw new SessionRecoveryError('This session has already been completed.')
        }

        const timeInMs = parseInstant(session.timeIn)
        if (timeInMs === null) {
          throw new SessionRecoveryError('The original Time In timestamp is invalid.')
        }
        if (timeOutMs <= timeInMs) {
          throw new SessionRecoveryError('Recovered Time Out must be later than the original Time In.')
        }
        const grossMs = timeOutMs - timeInMs
        if (input.breakMinutes * 60_000 > grossMs) {
          throw new SessionRecoveryError('Unpaid break cannot exceed the total elapsed duration.')
        }

        const conflict = await checkAttendanceIntervalConflict({
          profileId: input.profileId,
          startMs: timeInMs,
          endMs: timeOutMs,
          timezone: input.timezone,
          excludeSessionId: session.id,
          now,
          timeFormat: input.timeFormat,
        })
        if (conflict.hasConflict) {
          throw new SessionRecoveryError(
            conflict.message ?? 'Recovered Time Out overlaps another attendance session.',
          )
        }

        const nowIso = new Date(now).toISOString()
        const canonicalTimeOut = new Date(timeOutMs).toISOString()

        // Close any lingering open break at the recovered Time Out so no dangling open break remains.
        const openBreaks = await database.breakEvents
          .where('[attendanceSessionId+status]')
          .equals([session.id, 'open'])
          .toArray()
        for (const openBreak of openBreaks) {
          await database.breakEvents.put({
            ...openBreak,
            endTime: canonicalTimeOut,
            status: 'closed',
            resolvedAt: nowIso,
          })
        }

        const recoveredSession: AttendanceSession = {
          ...session,
          // Preserve original captured Time In verbatim.
          timeOut: canonicalTimeOut,
          breakMinutes: input.breakMinutes,
          breakDeductionMode: 'configured',
          status: 'completed',
          isAdjusted: true,
          reviewFlags: [],
          reviewedAt: nowIso,
          updatedAt: nowIso,
        }

        const recoveredDurations = selectSessionDurations(recoveredSession, [], now)
        recoveredSession.creditedMinutes = roundToSummaryMinutes(
          recoveredDurations.creditedMilliseconds,
        )

        const previousValues: AttendanceCorrectionValues = {
          workDate: session.workDate,
          timeIn: session.timeIn,
          breakMinutes: session.breakMinutes,
          status: session.status,
          breakDeductionMode: session.breakDeductionMode ?? 'tracked',
          ...(session.reviewFlags?.length ? { reviewFlags: session.reviewFlags } : {}),
        }

        const updatedValues: AttendanceCorrectionValues = {
          workDate: recoveredSession.workDate,
          timeIn: recoveredSession.timeIn,
          timeOut: recoveredSession.timeOut,
          breakMinutes: recoveredSession.breakMinutes,
          status: 'completed',
          breakDeductionMode: 'configured',
          grossMilliseconds: recoveredDurations.grossMilliseconds,
          unpaidBreakMilliseconds: recoveredDurations.unpaidBreakMilliseconds,
          creditedMilliseconds: recoveredDurations.creditedMilliseconds,
        }

        const correction: AttendanceCorrection = {
          id: crypto.randomUUID(),
          attendanceSessionId: session.id,
          previousValues,
          updatedValues,
          reason: trimmedReason,
          correctedAt: nowIso,
          actorLabel: input.actorLabel.trim() || 'Local device user',
          correctionSource: 'session-recovery',
          action: 'edit',
          ...(input.clientRequestId ? { clientRequestId: input.clientRequestId } : {}),
        }

        await database.attendanceSessions.put(recoveredSession)
        await database.attendanceCorrections.add(correction)

        return { session: recoveredSession, deduplicated: false } as const
      },
    ),
  )
}

export async function flagAttendanceSession(sessionId: EntityId, flag: AttendanceReviewFlag) {
  return database.transaction('rw', database.attendanceSessions, async () => {
    const session = await database.attendanceSessions.get(sessionId)
    if (!session) return false
    const reviewFlags = appendFlag(session.reviewFlags, flag)
    if (reviewFlags === session.reviewFlags) return false
    await database.attendanceSessions.update(sessionId, { reviewFlags })
    return true
  })
}

