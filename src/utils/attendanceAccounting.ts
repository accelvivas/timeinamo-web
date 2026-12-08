import type { AttendanceSession, BreakEvent, EntityId, ISODate } from '../types/domain'
import { getLocalDateKey, parseInstant } from './dateTime'
import { roundToSummaryMinutes, selectSessionDurations } from './sessionDuration'

export const ATTENDANCE_ACCOUNTING_POLICY = {
  allocationRule: 'allocate-by-start-work-date',
  allocationDescription:
    'Each completed session is allocated in full to the local work date of its Time In timestamp in your configured time zone. Overnight sessions crossing midnight stay on their start local date.',
  weekBoundaryRule: 'monday-to-sunday-local',
  weekBoundaryDescription:
    'Weekly totals group local work dates from Monday through Sunday in your configured time zone.',
  incompleteSessionRule: 'excluded-from-finalized-totals',
  incompleteSessionDescription:
    'In-progress sessions without a finalized Time Out are excluded from credited totals and shown separately as provisional.',
  roundingRule: 'accumulate-milliseconds-then-round-nearest-minute',
} as const

export interface WeekBounds {
  weekStart: ISODate
  weekEnd: ISODate
}

export interface DailyAttendanceAggregate {
  workDate: ISODate
  sessionCount: number
  adjustedCount: number
  grossMilliseconds: number
  breakMilliseconds: number
  creditedMilliseconds: number
}

export interface WeeklyAttendanceAggregate {
  weekStart: ISODate
  weekEnd: ISODate
  activeDays: number
  sessionCount: number
  adjustedCount: number
  grossMilliseconds: number
  breakMilliseconds: number
  creditedMilliseconds: number
}

export interface AttendanceAccountingSummary {
  hasTarget: boolean
  requiredHours: number
  targetMilliseconds: number
  totalGrossMilliseconds: number
  totalBreakMilliseconds: number
  totalCreditedMilliseconds: number
  remainingMilliseconds: number
  excessMilliseconds: number
  completionPercent: number | null
  activeDays: number
  completedSessionCount: number
  adjustedSessionCount: number
  incompleteSessionCount: number
  invalidSessionCount: number
  todayCompletedMilliseconds: number
  completedToday: boolean
  dailyAggregates: DailyAttendanceAggregate[]
  weeklyAggregates: WeeklyAttendanceAggregate[]
}

export interface AttendanceAccountingOptions {
  timezone: string
  requiredHours: number
  todayDateKey?: ISODate
}

function formatUtcDateKey(date: Date): ISODate {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Computes Monday–Sunday week bounds for a local YYYY-MM-DD work date using
 * pure UTC calendar arithmetic so the host OS time zone never shifts dates.
 */
export function getWeekBoundsForDateKey(dateKey: ISODate): WeekBounds {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) {
    return { weekStart: dateKey, weekEnd: dateKey }
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utcDate = new Date(Date.UTC(year, month - 1, day))
  // Convert JS Sunday=0..Saturday=6 to Monday=0..Sunday=6.
  const daysSinceMonday = (utcDate.getUTCDay() + 6) % 7
  const monday = new Date(Date.UTC(year, month - 1, day - daysSinceMonday))
  const sunday = new Date(Date.UTC(year, month - 1, day - daysSinceMonday + 6))
  return {
    weekStart: formatUtcDateKey(monday),
    weekEnd: formatUtcDateKey(sunday),
  }
}

/**
 * Resolves the canonical local work date for a session under the documented
 * allocate-by-start-work-date policy.
 */
export function resolveSessionWorkDate(session: AttendanceSession, timezone: string): ISODate {
  const timeInMs = parseInstant(session.timeIn)
  if (timeInMs !== null) {
    try {
      return getLocalDateKey(timeInMs, timezone)
    } catch {
      return session.workDate
    }
  }
  return session.workDate
}

export function formatCreditedHoursMinutes(milliseconds: number): string {
  const minutes = roundToSummaryMinutes(milliseconds)
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}h ${String(remainingMinutes).padStart(2, '0')}m`
}

export function summarizeAttendanceAccounting(
  sessions: AttendanceSession[],
  breaksBySession: Map<EntityId, BreakEvent[]>,
  options: AttendanceAccountingOptions,
): AttendanceAccountingSummary {
  const safeRequiredHours =
    Number.isFinite(options.requiredHours) && options.requiredHours > 0
      ? options.requiredHours
      : 0
  const hasTarget = safeRequiredHours > 0
  const targetMilliseconds = safeRequiredHours * 60 * 60 * 1000

  let totalGrossMilliseconds = 0
  let totalBreakMilliseconds = 0
  let totalCreditedMilliseconds = 0
  let completedSessionCount = 0
  let adjustedSessionCount = 0
  let incompleteSessionCount = 0
  let invalidSessionCount = 0
  let todayCompletedMilliseconds = 0
  let completedToday = false

  const dailyMap = new Map<ISODate, DailyAttendanceAggregate>()
  const weeklyMap = new Map<
    ISODate,
    {
      aggregate: WeeklyAttendanceAggregate
      dayKeys: Set<ISODate>
    }
  >()

  for (const session of sessions) {
    if (session.status !== 'completed') {
      incompleteSessionCount += 1
      continue
    }

    const breaks = breaksBySession.get(session.id) ?? []
    const durations = selectSessionDurations(session, breaks)
    const timeInMs = parseInstant(session.timeIn)
    const timeOutMs = session.timeOut ? parseInstant(session.timeOut) : null
    if (timeInMs === null || timeOutMs === null || timeOutMs < timeInMs) {
      invalidSessionCount += 1
      continue
    }

    const workDate = resolveSessionWorkDate(session, options.timezone)

    completedSessionCount += 1
    if (session.isAdjusted) adjustedSessionCount += 1

    totalGrossMilliseconds += durations.grossMilliseconds
    totalBreakMilliseconds += durations.unpaidBreakMilliseconds
    totalCreditedMilliseconds += durations.creditedMilliseconds

    if (options.todayDateKey && workDate === options.todayDateKey) {
      todayCompletedMilliseconds += durations.creditedMilliseconds
      completedToday = true
    }

    const existingDay = dailyMap.get(workDate)
    if (existingDay) {
      existingDay.sessionCount += 1
      if (session.isAdjusted) existingDay.adjustedCount += 1
      existingDay.grossMilliseconds += durations.grossMilliseconds
      existingDay.breakMilliseconds += durations.unpaidBreakMilliseconds
      existingDay.creditedMilliseconds += durations.creditedMilliseconds
    } else {
      dailyMap.set(workDate, {
        workDate,
        sessionCount: 1,
        adjustedCount: session.isAdjusted ? 1 : 0,
        grossMilliseconds: durations.grossMilliseconds,
        breakMilliseconds: durations.unpaidBreakMilliseconds,
        creditedMilliseconds: durations.creditedMilliseconds,
      })
    }

    const { weekStart, weekEnd } = getWeekBoundsForDateKey(workDate)
    const existingWeek = weeklyMap.get(weekStart)
    if (existingWeek) {
      existingWeek.dayKeys.add(workDate)
      existingWeek.aggregate.activeDays = existingWeek.dayKeys.size
      existingWeek.aggregate.sessionCount += 1
      if (session.isAdjusted) existingWeek.aggregate.adjustedCount += 1
      existingWeek.aggregate.grossMilliseconds += durations.grossMilliseconds
      existingWeek.aggregate.breakMilliseconds += durations.unpaidBreakMilliseconds
      existingWeek.aggregate.creditedMilliseconds += durations.creditedMilliseconds
    } else {
      weeklyMap.set(weekStart, {
        dayKeys: new Set([workDate]),
        aggregate: {
          weekStart,
          weekEnd,
          activeDays: 1,
          sessionCount: 1,
          adjustedCount: session.isAdjusted ? 1 : 0,
          grossMilliseconds: durations.grossMilliseconds,
          breakMilliseconds: durations.unpaidBreakMilliseconds,
          creditedMilliseconds: durations.creditedMilliseconds,
        },
      })
    }
  }

  const remainingMilliseconds = hasTarget
    ? Math.max(0, targetMilliseconds - totalCreditedMilliseconds)
    : 0
  const excessMilliseconds = hasTarget
    ? Math.max(0, totalCreditedMilliseconds - targetMilliseconds)
    : 0
  const completionPercent = hasTarget
    ? Math.min(100, (totalCreditedMilliseconds / targetMilliseconds) * 100)
    : null

  const dailyAggregates = Array.from(dailyMap.values()).sort((left, right) =>
    right.workDate.localeCompare(left.workDate),
  )
  const weeklyAggregates = Array.from(weeklyMap.values())
    .map((entry) => entry.aggregate)
    .sort((left, right) => right.weekStart.localeCompare(left.weekStart))

  return {
    hasTarget,
    requiredHours: safeRequiredHours,
    targetMilliseconds,
    totalGrossMilliseconds,
    totalBreakMilliseconds,
    totalCreditedMilliseconds,
    remainingMilliseconds,
    excessMilliseconds,
    completionPercent,
    activeDays: dailyMap.size,
    completedSessionCount,
    adjustedSessionCount,
    incompleteSessionCount,
    invalidSessionCount,
    todayCompletedMilliseconds,
    completedToday,
    dailyAggregates,
    weeklyAggregates,
  }
}
