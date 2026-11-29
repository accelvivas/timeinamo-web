import { database } from '../database/database'
import type { AttendanceReviewFlag, AttendanceSession, BreakDeductionMode, BreakReviewFlag, EntityId } from '../types/domain'
import { getLocalDateKey, parseInstant, toISOString } from '../utils/dateTime'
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

  return database.transaction('rw', database.attendanceSessions, async () => {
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
      isAdjusted: false,
      reviewFlags: [],
      breakDeductionMode,
    }
    await database.attendanceSessions.add(session)
    return { session, created: true } as const
  })
}

export async function timeOut({ profileId, capturedAt = Date.now(), openBreakResolution }: TimeOutInput) {
  const capturedValue = toISOString(capturedAt)
  const capturedMilliseconds = parseInstant(capturedValue)!

  return database.transaction('rw', database.attendanceSessions, database.breakEvents, async () => {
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
    }
    await database.attendanceSessions.put(completed)
    return { session: completed, completed: true, requiresBreakResolution: false } as const
  })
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

