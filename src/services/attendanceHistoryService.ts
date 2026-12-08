import { database } from '../database/database'
import type {
  AttendanceCorrection,
  AttendanceSession,
  BreakEvent,
  EntityId,
  ISODate,
} from '../types/domain'
import {
  canCorrectSession,
  getSessionAnomalyReasons,
  validateCorrectionProposal,
  type CorrectionProposalInput,
} from '../utils/attendanceCorrection'
import { withAttendanceWriteLock } from '../utils/attendanceTabCoordinator'
import { parseInstant, toISOString } from '../utils/dateTime'
import { selectSessionDurations } from '../utils/sessionDuration'
import { checkAttendanceIntervalConflict } from './attendanceValidationService'

export type AttendanceHistoryStatusFilter =
  | 'all'
  | 'in-progress'
  | 'completed'
  | 'needs-review'
  | 'adjusted'

export type AttendanceHistorySourceFilter = 'all' | 'manual' | 'timer'

export interface AttendanceHistoryFilter {
  profileId: EntityId
  timezone: string
  specificDate?: ISODate
  month?: string
  fromDate?: ISODate
  toDate?: ISODate
  status?: AttendanceHistoryStatusFilter
  source?: AttendanceHistorySourceFilter
  minCreditedMinutes?: number
  maxCreditedMinutes?: number
  page?: number
  pageSize?: number
  now?: number
}

export function matchesAttendanceHoursFilter(
  creditedMilliseconds: number,
  minCreditedMinutes?: number,
  maxCreditedMinutes?: number,
): boolean {
  const creditedMinutes = creditedMilliseconds / 60_000
  if (
    minCreditedMinutes !== undefined &&
    Number.isFinite(minCreditedMinutes) &&
    creditedMinutes < minCreditedMinutes - 0.001
  ) {
    return false
  }
  if (
    maxCreditedMinutes !== undefined &&
    Number.isFinite(maxCreditedMinutes) &&
    creditedMinutes > maxCreditedMinutes + 0.001
  ) {
    return false
  }
  return true
}

export interface AttendanceHistoryItem {
  session: AttendanceSession
  breaks: BreakEvent[]
  correctionCount: number
  latestCorrection?: AttendanceCorrection
  durations: ReturnType<typeof selectSessionDurations>
  anomalyReasons: string[]
  isAbnormal: boolean
  canCorrect: boolean
}

export interface AttendanceHistoryPageResult {
  items: AttendanceHistoryItem[]
  totalCount: number
  page: number
  pageSize: number
  totalPages: number
  hasInvalidDateRange: boolean
}

export interface AttendanceSessionDetail {
  session: AttendanceSession
  breaks: BreakEvent[]
  corrections: AttendanceCorrection[]
  durations: ReturnType<typeof selectSessionDurations>
  anomalyReasons: string[]
  isAbnormal: boolean
  canCorrect: boolean
}

export interface ApplyCorrectionInput {
  sessionId: EntityId
  proposal: CorrectionProposalInput
  actorLabel: string
  clientRequestId?: string
  correctedAt?: number | Date
}

export interface ApplyCorrectionResult {
  session: AttendanceSession
  breaks: BreakEvent[]
  correction: AttendanceCorrection
  deduplicated: boolean
}

export class AttendanceCorrectionError extends Error {
  constructor(
    public readonly code: 'not-found' | 'not-correctable' | 'validation',
    message: string,
    public readonly validationErrors: string[] = [],
  ) {
    super(message)
    this.name = 'AttendanceCorrectionError'
  }
}

export const DEFAULT_HISTORY_PAGE_SIZE = 10

function getMonthDateBounds(month: string): { start: ISODate; end: ISODate } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month.trim())
  if (!match) return null
  const year = Number(match[1])
  const monthNumber = Number(match[2])
  if (monthNumber < 1 || monthNumber > 12) return null
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return {
    start: `${match[1]}-${match[2]}-01`,
    end: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`,
  }
}

function compareSessionsChronologicalDesc(left: AttendanceSession, right: AttendanceSession): number {
  const leftMs = parseInstant(left.timeIn) ?? 0
  const rightMs = parseInstant(right.timeIn) ?? 0
  if (rightMs !== leftMs) return rightMs - leftMs
  if (right.workDate !== left.workDate) return right.workDate.localeCompare(left.workDate)
  return right.id.localeCompare(left.id)
}

function groupBySessionId<T extends { attendanceSessionId: EntityId }>(rows: T[]): Map<EntityId, T[]> {
  const map = new Map<EntityId, T[]>()
  for (const row of rows) {
    const existing = map.get(row.attendanceSessionId)
    if (existing) existing.push(row)
    else map.set(row.attendanceSessionId, [row])
  }
  return map
}

async function loadFilteredSessions(filter: AttendanceHistoryFilter): Promise<{
  sessions: AttendanceSession[]
  breaksBySession?: Map<EntityId, BreakEvent[]>
  hasInvalidDateRange: boolean
}> {
  const specificDate = filter.specificDate?.trim() || undefined
  const fromDate = filter.fromDate?.trim() || undefined
  const toDate = filter.toDate?.trim() || undefined
  if (fromDate && toDate && fromDate > toDate) {
    return { sessions: [], hasInvalidDateRange: true }
  }

  let minDate = fromDate
  let maxDate = toDate
  if (specificDate) {
    minDate = minDate ? (minDate > specificDate ? minDate : specificDate) : specificDate
    maxDate = maxDate ? (maxDate < specificDate ? maxDate : specificDate) : specificDate
    if (minDate > maxDate) {
      return { sessions: [], hasInvalidDateRange: false }
    }
  }
  if (filter.month?.trim()) {
    const bounds = getMonthDateBounds(filter.month)
    if (!bounds) return { sessions: [], hasInvalidDateRange: false }
    minDate = minDate ? (minDate > bounds.start ? minDate : bounds.start) : bounds.start
    maxDate = maxDate ? (maxDate < bounds.end ? maxDate : bounds.end) : bounds.end
    if (minDate > maxDate) {
      return { sessions: [], hasInvalidDateRange: false }
    }
  }

  let candidates: AttendanceSession[]
  if (minDate || maxDate) {
    const lower = minDate ?? '0000-01-01'
    const upper = maxDate ?? '9999-12-31'
    candidates = await database.attendanceSessions
      .where('[profileId+workDate]')
      .between([filter.profileId, lower], [filter.profileId, upper], true, true)
      .toArray()
  } else {
    candidates = await database.attendanceSessions
      .where('profileId')
      .equals(filter.profileId)
      .toArray()
  }

  candidates.sort(compareSessionsChronologicalDesc)

  const source = filter.source ?? 'all'
  if (source === 'manual') {
    candidates = candidates.filter((session) => (session.entryMethod ?? session.source) === 'manual')
  } else if (source === 'timer') {
    candidates = candidates.filter((session) => (session.entryMethod ?? session.source) !== 'manual')
  }

  let breaksBySession: Map<EntityId, BreakEvent[]> | undefined
  const ensureBreaks = async (): Promise<Map<EntityId, BreakEvent[]>> => {
    if (breaksBySession) return breaksBySession
    const ids = candidates.map((session) => session.id)
    const allBreaks = ids.length
      ? await database.breakEvents.where('attendanceSessionId').anyOf(ids).toArray()
      : []
    breaksBySession = groupBySessionId(allBreaks)
    return breaksBySession
  }

  const now = filter.now ?? Date.now()
  const status = filter.status ?? 'all'
  if (status === 'in-progress') {
    candidates = candidates.filter((session) => session.status === 'in-progress')
  } else if (status === 'completed') {
    candidates = candidates.filter((session) => session.status === 'completed')
  } else if (status === 'adjusted') {
    candidates = candidates.filter((session) => session.isAdjusted)
  } else if (status === 'needs-review') {
    const breakMap = await ensureBreaks()
    candidates = candidates.filter((session) => {
      const breaks = breakMap.get(session.id) ?? []
      const durations = selectSessionDurations(session, breaks, now)
      return (
        durations.hasInvalidTimestamps ||
        getSessionAnomalyReasons(session, breaks, durations.grossMilliseconds, filter.timezone, now).length > 0
      )
    })
  }

  const hasHoursFilter =
    (filter.minCreditedMinutes !== undefined && Number.isFinite(filter.minCreditedMinutes)) ||
    (filter.maxCreditedMinutes !== undefined && Number.isFinite(filter.maxCreditedMinutes))

  if (hasHoursFilter && candidates.length > 0) {
    const breakMap = await ensureBreaks()
    candidates = candidates.filter((session) => {
      const breaks = breakMap.get(session.id) ?? []
      const durations = selectSessionDurations(session, breaks, now)
      return matchesAttendanceHoursFilter(
        durations.creditedMilliseconds,
        filter.minCreditedMinutes,
        filter.maxCreditedMinutes,
      )
    })
  }

  return { sessions: candidates, breaksBySession, hasInvalidDateRange: false }
}

async function hydrateHistoryItems(
  sessions: AttendanceSession[],
  timezone: string,
  now: number,
  preloadedBreaks?: Map<EntityId, BreakEvent[]>,
): Promise<AttendanceHistoryItem[]> {
  if (sessions.length === 0) return []
  const ids = sessions.map((session) => session.id)

  const breaksBySession =
    preloadedBreaks ??
    groupBySessionId(await database.breakEvents.where('attendanceSessionId').anyOf(ids).toArray())

  const corrections = await database.attendanceCorrections
    .where('attendanceSessionId')
    .anyOf(ids)
    .toArray()
  const correctionsBySession = groupBySessionId(corrections)

  return sessions.map((session) => {
    const breaks = [...(breaksBySession.get(session.id) ?? [])].sort(
      (left, right) => (parseInstant(left.startTime) ?? 0) - (parseInstant(right.startTime) ?? 0),
    )
    const sessionCorrections = [...(correctionsBySession.get(session.id) ?? [])].sort(
      (left, right) => (parseInstant(right.correctedAt) ?? 0) - (parseInstant(left.correctedAt) ?? 0),
    )
    const durations = selectSessionDurations(session, breaks, now)
    const anomalyReasons = getSessionAnomalyReasons(
      session,
      breaks,
      durations.grossMilliseconds,
      timezone,
      now,
    )
    const isAbnormal = durations.hasInvalidTimestamps || anomalyReasons.length > 0

    return {
      session,
      breaks,
      correctionCount: sessionCorrections.length,
      latestCorrection: sessionCorrections[0],
      durations,
      anomalyReasons,
      isAbnormal,
      canCorrect: session.status === 'completed' || isAbnormal,
    }
  })
}

export async function queryAttendanceHistory(
  filter: AttendanceHistoryFilter,
): Promise<AttendanceHistoryPageResult> {
  const pageSize = Math.max(1, Math.min(50, filter.pageSize ?? DEFAULT_HISTORY_PAGE_SIZE))
  const requestedPage = Math.max(1, filter.page ?? 1)
  const now = filter.now ?? Date.now()

  const { sessions, breaksBySession, hasInvalidDateRange } = await loadFilteredSessions(filter)
  if (hasInvalidDateRange || sessions.length === 0) {
    return {
      items: [],
      totalCount: 0,
      page: 1,
      pageSize,
      totalPages: 1,
      hasInvalidDateRange,
    }
  }

  const totalCount = sessions.length
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const page = Math.min(requestedPage, totalPages)
  const offset = (page - 1) * pageSize
  const pageSessions = sessions.slice(offset, offset + pageSize)

  const items = await hydrateHistoryItems(pageSessions, filter.timezone, now, breaksBySession)

  return {
    items,
    totalCount,
    page,
    pageSize,
    totalPages,
    hasInvalidDateRange: false,
  }
}

export async function queryAllFilteredAttendanceForExport(
  filter: Omit<AttendanceHistoryFilter, 'page' | 'pageSize'>,
): Promise<AttendanceHistoryItem[]> {
  const now = filter.now ?? Date.now()
  const { sessions, breaksBySession, hasInvalidDateRange } = await loadFilteredSessions(filter)
  if (hasInvalidDateRange || sessions.length === 0) return []
  return hydrateHistoryItems(sessions, filter.timezone, now, breaksBySession)
}

export async function getAttendanceSessionDetail(
  sessionId: EntityId,
  timezone: string,
  now = Date.now(),
): Promise<AttendanceSessionDetail | null> {
  const session = await database.attendanceSessions.get(sessionId)
  if (!session) return null

  const breaks = await database.breakEvents
    .where('attendanceSessionId')
    .equals(sessionId)
    .sortBy('startTime')

  const corrections = (
    await database.attendanceCorrections.where('attendanceSessionId').equals(sessionId).toArray()
  ).sort((left, right) => (parseInstant(right.correctedAt) ?? 0) - (parseInstant(left.correctedAt) ?? 0))

  const durations = selectSessionDurations(session, breaks, now)
  const anomalyReasons = getSessionAnomalyReasons(
    session,
    breaks,
    durations.grossMilliseconds,
    timezone,
    now,
  )
  const isAbnormal = durations.hasInvalidTimestamps || anomalyReasons.length > 0

  return {
    session,
    breaks,
    corrections,
    durations,
    anomalyReasons,
    isAbnormal,
    canCorrect: session.status === 'completed' || isAbnormal,
  }
}

export async function applyAttendanceCorrection({
  sessionId,
  proposal,
  actorLabel,
  clientRequestId,
  correctedAt = Date.now(),
}: ApplyCorrectionInput): Promise<ApplyCorrectionResult> {
  const correctedIso = toISOString(correctedAt)
  const correctedMs = parseInstant(correctedIso)!

  return withAttendanceWriteLock('attendance-correction', () =>
    database.transaction(
      'rw',
      database.attendanceSessions,
      database.breakEvents,
      database.attendanceCorrections,
      async () => {
        if (clientRequestId) {
          const existingCorrection = await database.attendanceCorrections
            .where('clientRequestId')
            .equals(clientRequestId)
            .first()
          if (existingCorrection) {
            const existingSession = await database.attendanceSessions.get(
              existingCorrection.attendanceSessionId,
            )
            const existingBreaks = await database.breakEvents
              .where('attendanceSessionId')
              .equals(existingCorrection.attendanceSessionId)
              .sortBy('startTime')
            if (existingSession) {
              return {
                session: existingSession,
                breaks: existingBreaks,
                correction: existingCorrection,
                deduplicated: true,
              }
            }
          }
        }

        const session = await database.attendanceSessions.get(sessionId)
        if (!session) {
          throw new AttendanceCorrectionError('not-found', 'The attendance session could not be found.')
        }

        const currentBreaks = await database.breakEvents
          .where('attendanceSessionId')
          .equals(sessionId)
          .sortBy('startTime')

        if (!canCorrectSession(session, currentBreaks, proposal.timezone, correctedMs)) {
          throw new AttendanceCorrectionError(
            'not-correctable',
            'Active sessions without anomalies must be ended normally with Time Out before editing.',
          )
        }

        const validation = validateCorrectionProposal(session, currentBreaks, proposal, correctedMs)
        if (!validation.valid) {
          throw new AttendanceCorrectionError(
            'validation',
            validation.errors[0] ?? 'Correction validation failed.',
            validation.errors,
          )
        }

        const startMs = parseInstant(validation.updatedSession.timeIn)
        const endMs = validation.updatedSession.timeOut
          ? parseInstant(validation.updatedSession.timeOut)
          : null
        if (startMs !== null && endMs !== null) {
          const conflict = await checkAttendanceIntervalConflict({
            profileId: session.profileId,
            startMs,
            endMs,
            timezone: proposal.timezone,
            excludeSessionId: session.id,
            now: correctedMs,
          })
          if (conflict.hasConflict) {
            const message =
              conflict.message ?? 'Proposed timestamps overlap another attendance session.'
            throw new AttendanceCorrectionError('validation', message, [message])
          }
        }

        await database.attendanceSessions.put(validation.updatedSession)

        if (proposal.breakDeductionMode === 'tracked') {
          await database.breakEvents.where('attendanceSessionId').equals(sessionId).delete()
          if (validation.updatedBreaks.length > 0) {
            await database.breakEvents.bulkAdd(validation.updatedBreaks)
          }
        }

        const correction: AttendanceCorrection = {
          id: crypto.randomUUID(),
          attendanceSessionId: sessionId,
          previousValues: validation.previousValues,
          updatedValues: validation.updatedValues,
          reason: proposal.reason.trim(),
          correctedAt: correctedIso,
          actorLabel: actorLabel.trim() || 'Local device user',
          correctionSource: 'manual-correction',
          action: 'edit',
          ...(clientRequestId ? { clientRequestId } : {}),
        }

        await database.attendanceCorrections.add(correction)

        return {
          session: validation.updatedSession,
          breaks:
            proposal.breakDeductionMode === 'tracked' ? validation.updatedBreaks : currentBreaks,
          correction,
          deduplicated: false,
        }
      },
    ),
  )
}

export class AttendanceDeletionError extends Error {
  constructor(
    public readonly code: 'active-session' | 'storage',
    message: string,
  ) {
    super(message)
    this.name = 'AttendanceDeletionError'
  }
}

export interface DeleteAttendanceResult {
  deleted: boolean
  alreadyRemoved: boolean
}

/**
 * Deletes a completed attendance record (real-time or manual) atomically by ID,
 * preserving an audit deletion tombstone in attendanceCorrections.
 * Active in-progress sessions are strictly protected from deletion.
 */
export async function deleteCompletedAttendanceSession(
  sessionId: EntityId,
  profileId: EntityId,
  actorLabel = 'Local device user',
): Promise<DeleteAttendanceResult> {
  if (!sessionId || !profileId) {
    return { deleted: false, alreadyRemoved: true }
  }

  try {
    return await withAttendanceWriteLock('attendance-delete', () =>
      database.transaction(
        'rw',
        database.attendanceSessions,
        database.attendanceCorrections,
        database.breakEvents,
        async () => {
          const existing = await database.attendanceSessions.get(sessionId)
          if (!existing || existing.profileId !== profileId) {
            return { deleted: false, alreadyRemoved: true }
          }

          if (existing.status !== 'completed') {
            throw new AttendanceDeletionError(
              'active-session',
              'Active work sessions cannot be deleted. End or recover the session first.',
            )
          }

          const breaks = await database.breakEvents
            .where('attendanceSessionId')
            .equals(sessionId)
            .toArray()
          const previousDurations = selectSessionDurations(existing, breaks)
          const nowIso = new Date().toISOString()

          const tombstone: AttendanceCorrection = {
            id: crypto.randomUUID(),
            attendanceSessionId: existing.id,
            previousValues: {
              workDate: existing.workDate,
              timeIn: existing.timeIn,
              ...(existing.timeOut ? { timeOut: existing.timeOut } : {}),
              breakMinutes: existing.breakMinutes,
              status: existing.status,
              breakDeductionMode: existing.breakDeductionMode ?? 'tracked',
              grossMilliseconds: previousDurations.grossMilliseconds,
              unpaidBreakMilliseconds: previousDurations.unpaidBreakMilliseconds,
              creditedMilliseconds: previousDurations.creditedMilliseconds,
            },
            updatedValues: {},
            reason:
              (existing.entryMethod ?? existing.source) === 'manual'
                ? 'Deleted manually entered historical attendance record.'
                : 'Deleted completed attendance record.',
            correctedAt: nowIso,
            actorLabel: actorLabel.trim() || 'Local device user',
            correctionSource: 'deletion-tombstone',
            action: 'delete',
          }

          await database.attendanceCorrections.add(tombstone)
          await database.breakEvents.where('attendanceSessionId').equals(sessionId).delete()
          await database.attendanceSessions.delete(sessionId)

          return { deleted: true, alreadyRemoved: false }
        },
      ),
    )
  } catch (error) {
    if (error instanceof AttendanceDeletionError) throw error
    throw new AttendanceDeletionError(
      'storage',
      'Unable to delete the record. Please try again.',
    )
  }
}
