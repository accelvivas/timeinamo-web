import { database } from '../database/database'
import type { AttendanceSession, BreakEvent, EntityId, ISODate } from '../types/domain'
import {
  resolveSessionWorkDate,
  summarizeAttendanceAccounting,
  type AttendanceAccountingSummary,
} from '../utils/attendanceAccounting'
import {
  buildMonthCalendarGrid,
  deriveDayAttendanceStatus,
  shiftDateKeyDays,
  type CalendarDayStatus,
  type MonthCalendarGrid,
} from '../utils/attendanceCalendar'
import { canCorrectSession, getSessionAnomalyReasons } from '../utils/attendanceCorrection'
import { parseInstant } from '../utils/dateTime'
import { selectSessionDurations } from '../utils/sessionDuration'

export interface CalendarSessionItem {
  session: AttendanceSession
  breaks: BreakEvent[]
  durations: ReturnType<typeof selectSessionDurations>
  anomalyReasons: string[]
  isAbnormal: boolean
  canCorrect: boolean
}

export interface CalendarDayData {
  dateKey: ISODate
  status: CalendarDayStatus
  hasAdjusted: boolean
  sessions: CalendarSessionItem[]
  completedGrossMilliseconds: number
  completedBreakMilliseconds: number
  completedCreditedMilliseconds: number
  activeSessionCount: number
  completedSessionCount: number
}

export interface MonthlyCalendarData {
  grid: MonthCalendarGrid
  daysByDate: Map<ISODate, CalendarDayData>
  monthlySummary: AttendanceAccountingSummary
}

export interface MonthlyCalendarQueryInput {
  profileId: EntityId
  year: number
  month: number
  timezone: string
  requiredHours: number
  now?: number
}

function groupBreaksBySession(breakEvents: BreakEvent[]): Map<EntityId, BreakEvent[]> {
  const map = new Map<EntityId, BreakEvent[]>()
  for (const event of breakEvents) {
    const existing = map.get(event.attendanceSessionId)
    if (existing) existing.push(event)
    else map.set(event.attendanceSessionId, [event])
  }
  return map
}

export async function queryMonthlyAttendanceCalendar({
  profileId,
  year,
  month,
  timezone,
  requiredHours,
  now = Date.now(),
}: MonthlyCalendarQueryInput): Promise<MonthlyCalendarData> {
  const grid = buildMonthCalendarGrid(year, month)

  // Pad by +/- 1 day on the IndexedDB workDate index to capture any boundary
  // sessions whose local date shifted after a user timezone change, then bucket
  // strictly using the canonical allocate-by-start-work-date rule.
  const queryStart = shiftDateKeyDays(grid.gridStartDate, -1)
  const queryEnd = shiftDateKeyDays(grid.gridEndDate, 1)

  const rangeSessions = await database.attendanceSessions
    .where('[profileId+workDate]')
    .between([profileId, queryStart], [profileId, queryEnd], true, true)
    .toArray()

  const sessionIds = rangeSessions.map((session) => session.id)
  const breakEvents = sessionIds.length
    ? await database.breakEvents.where('attendanceSessionId').anyOf(sessionIds).toArray()
    : []
  const breaksBySession = groupBreaksBySession(breakEvents)

  const sessionsByDate = new Map<ISODate, AttendanceSession[]>()
  const currentMonthSessions: AttendanceSession[] = []

  for (const session of rangeSessions) {
    const workDate = resolveSessionWorkDate(session, timezone)
    if (workDate >= grid.gridStartDate && workDate <= grid.gridEndDate) {
      const bucket = sessionsByDate.get(workDate)
      if (bucket) bucket.push(session)
      else sessionsByDate.set(workDate, [session])
    }
    if (workDate >= grid.monthStartDate && workDate <= grid.monthEndDate) {
      currentMonthSessions.push(session)
    }
  }

  const daysByDate = new Map<ISODate, CalendarDayData>()
  for (const [dateKey, daySessions] of sessionsByDate.entries()) {
    daySessions.sort(
      (left, right) => (parseInstant(left.timeIn) ?? 0) - (parseInstant(right.timeIn) ?? 0),
    )

    let completedGrossMilliseconds = 0
    let completedBreakMilliseconds = 0
    let completedCreditedMilliseconds = 0
    let activeSessionCount = 0
    let completedSessionCount = 0

    const items: CalendarSessionItem[] = daySessions.map((session) => {
      const breaks = [...(breaksBySession.get(session.id) ?? [])].sort(
        (left, right) => (parseInstant(left.startTime) ?? 0) - (parseInstant(right.startTime) ?? 0),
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

      if (session.status === 'completed') {
        completedSessionCount += 1
        if (!durations.hasInvalidTimestamps) {
          completedGrossMilliseconds += durations.grossMilliseconds
          completedBreakMilliseconds += durations.unpaidBreakMilliseconds
          completedCreditedMilliseconds += durations.creditedMilliseconds
        }
      } else {
        activeSessionCount += 1
      }

      return {
        session,
        breaks,
        durations,
        anomalyReasons,
        isAbnormal,
        canCorrect: canCorrectSession(session, breaks, timezone, now),
      }
    })

    const { status, hasAdjusted } = deriveDayAttendanceStatus(daySessions)

    daysByDate.set(dateKey, {
      dateKey,
      status,
      hasAdjusted,
      sessions: items,
      completedGrossMilliseconds,
      completedBreakMilliseconds,
      completedCreditedMilliseconds,
      activeSessionCount,
      completedSessionCount,
    })
  }

  const monthlySummary = summarizeAttendanceAccounting(currentMonthSessions, breaksBySession, {
    timezone,
    requiredHours,
  })

  return {
    grid,
    daysByDate,
    monthlySummary,
  }
}
