import type { ISODate, ScheduleException, WorkSettings } from '../types/domain'
import type { AttendanceAccountingSummary, DailyAttendanceAggregate } from './attendanceAccounting'
import { formatCreditedHoursMinutes, getWeekBoundsForDateKey } from './attendanceAccounting'
import { shiftDateKeyDays } from './attendanceCalendar'
import { roundToSummaryMinutes } from './sessionDuration'

export type PredictionMode = 'planned-schedule' | 'historical-average'

export const MIN_HISTORY_DAYS_FOR_PREDICTION = 3
export const MAX_FORECAST_CALENDAR_DAYS = 1460 // 4-year safety bound

export interface CompletionPrediction {
  mode: PredictionMode
  status: 'projected' | 'completed' | 'no-target' | 'insufficient-history' | 'unavailable'
  estimatedCompletionDate: ISODate | null
  remainingMinutes: number
  remainingWorkdays: number | null
  expectedDailyMinutes: number | null
  methodologyLabel: string
  message: string
  historyDaysUsed: number
}

export interface WeeklyGoalHistoryItem {
  weekStart: ISODate
  weekEnd: ISODate
  creditedMinutes: number
  targetMinutes: number
  remainingMinutes: number
  achievementPercent: number | null
  activeDays: number
}

export interface WeeklyGoalSummary {
  enabled: boolean
  targetHours: number
  targetMinutes: number
  currentWeekStart: ISODate
  currentWeekEnd: ISODate
  currentWeekCreditedMinutes: number
  currentWeekRemainingMinutes: number
  currentWeekAchievementPercent: number | null
  history: WeeklyGoalHistoryItem[]
}

export interface MonthlyAggregate {
  monthKey: string // YYYY-MM
  activeDays: number
  sessionCount: number
  creditedMinutes: number
}

export interface MonthComparison {
  currentMonthKey: string
  previousMonthKey: string
  currentMonthMinutes: number
  previousMonthMinutes: number
  differenceMinutes: number
  isCurrentMonthPartial: boolean
}

export interface ProgressInsightsSummary {
  averageMinutesPerWorkday: number | null
  averageWeeklyMinutes: number | null
  bestWorkday: DailyAttendanceAggregate | null
  monthlyAggregates: MonthlyAggregate[]
  monthComparison: MonthComparison
  projectedCumulativeMinutes: number | null
  actualCumulativeMinutes: number
  observations: string[]
}

export function parseLocalTimeToMinutes(timeStr: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeStr.trim())
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

/**
 * Computes net scheduled credited minutes per normal workday from WorkSettings.
 * Supports overnight schedules (when workEnd <= workStart, adds 24h).
 */
export function computeScheduledDailyMinutes(
  settings: Pick<WorkSettings, 'workStart' | 'workEnd' | 'defaultBreakMinutes'>,
): number {
  const start = parseLocalTimeToMinutes(settings.workStart)
  const end = parseLocalTimeToMinutes(settings.workEnd)
  if (start === null || end === null) return 0
  const grossMinutes = end > start ? end - start : 24 * 60 - start + end
  const breakMinutes = Math.max(0, Math.round(settings.defaultBreakMinutes || 0))
  return Math.max(0, grossMinutes - breakMinutes)
}

function getUtcDayOfWeek(dateKey: ISODate): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return 0
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay()
}

function getPreviousMonthKey(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  const prev = new Date(Date.UTC(year, month - 2, 1))
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`
}

export function predictOjtCompletion(options: {
  accounting: AttendanceAccountingSummary
  settings: WorkSettings
  exceptions: ScheduleException[]
  todayDateKey: ISODate
  mode: PredictionMode
}): CompletionPrediction {
  const { accounting, settings, exceptions, todayDateKey, mode } = options
  const methodologyLabel =
    mode === 'planned-schedule'
      ? 'Based on your planned schedule'
      : 'Based on your recorded attendance average'

  if (!accounting.hasTarget) {
    return {
      mode,
      status: 'no-target',
      estimatedCompletionDate: null,
      remainingMinutes: 0,
      remainingWorkdays: null,
      expectedDailyMinutes: null,
      methodologyLabel,
      message: 'Configure a positive OJT target in Settings to estimate a completion date.',
      historyDaysUsed: 0,
    }
  }

  const targetMinutes = Math.round(accounting.requiredHours * 60)
  const creditedMinutes = roundToSummaryMinutes(accounting.totalCreditedMilliseconds)
  const remainingMinutes = Math.max(0, targetMinutes - creditedMinutes)

  if (remainingMinutes === 0) {
    return {
      mode,
      status: 'completed',
      estimatedCompletionDate: todayDateKey,
      remainingMinutes: 0,
      remainingWorkdays: 0,
      expectedDailyMinutes: null,
      methodologyLabel,
      message: 'OJT hour requirement completed.',
      historyDaysUsed: accounting.activeDays,
    }
  }

  // Filter historical completed workdays strictly on or before todayDateKey.
  const eligibleHistoryDays = accounting.dailyAggregates.filter(
    (day) => day.workDate <= todayDateKey && day.creditedMilliseconds > 0,
  )

  let baselineDailyMinutes = 0
  if (mode === 'planned-schedule') {
    baselineDailyMinutes = computeScheduledDailyMinutes(settings)
    if (baselineDailyMinutes <= 0) {
      return {
        mode,
        status: 'unavailable',
        estimatedCompletionDate: null,
        remainingMinutes,
        remainingWorkdays: null,
        expectedDailyMinutes: 0,
        methodologyLabel,
        message:
          'Scheduled daily credited hours are 0. Review your work schedule and unpaid break in Settings.',
        historyDaysUsed: eligibleHistoryDays.length,
      }
    }
  } else {
    if (eligibleHistoryDays.length < MIN_HISTORY_DAYS_FOR_PREDICTION) {
      return {
        mode,
        status: 'insufficient-history',
        estimatedCompletionDate: null,
        remainingMinutes,
        remainingWorkdays: null,
        expectedDailyMinutes: null,
        methodologyLabel,
        message: 'Not enough recorded attendance to estimate from your history.',
        historyDaysUsed: eligibleHistoryDays.length,
      }
    }
    const totalHistoryMinutes = eligibleHistoryDays.reduce(
      (sum, day) => sum + roundToSummaryMinutes(day.creditedMilliseconds),
      0,
    )
    baselineDailyMinutes = Math.round(totalHistoryMinutes / eligibleHistoryDays.length)
    if (baselineDailyMinutes <= 0) {
      return {
        mode,
        status: 'insufficient-history',
        estimatedCompletionDate: null,
        remainingMinutes,
        remainingWorkdays: null,
        expectedDailyMinutes: 0,
        methodologyLabel,
        message: 'Not enough recorded attendance to estimate from your history.',
        historyDaysUsed: eligibleHistoryDays.length,
      }
    }
  }

  const workingDaySet = new Set(settings.workingDays)
  const exceptionsByDate = new Map<ISODate, ScheduleException>()
  for (const ex of exceptions) {
    exceptionsByDate.set(ex.exceptionDate, ex)
  }

  const hasCustomWorkdayException = exceptions.some(
    (ex) =>
      ex.exceptionDate >= todayDateKey &&
      (ex.exceptionType === 'custom-workday' || ex.exceptionType === 'adjusted-schedule'),
  )
  if (workingDaySet.size === 0 && !hasCustomWorkdayException) {
    return {
      mode,
      status: 'unavailable',
      estimatedCompletionDate: null,
      remainingMinutes,
      remainingWorkdays: null,
      expectedDailyMinutes: baselineDailyMinutes,
      methodologyLabel,
      message: 'No working days are configured. Select working days in Settings to project completion.',
      historyDaysUsed: eligibleHistoryDays.length,
    }
  }

  // If today already has completed attendance, start projecting from tomorrow.
  let cursorDate: ISODate = accounting.completedToday
    ? shiftDateKeyDays(todayDateKey, 1)
    : todayDateKey

  let accumulatedMinutes = 0
  let projectedWorkdays = 0

  for (let step = 0; step < MAX_FORECAST_CALENDAR_DAYS; step += 1) {
    const exception = exceptionsByDate.get(cursorDate)
    let dayExpectedMinutes = 0

    if (exception) {
      if (
        exception.exceptionType === 'nonworking-day' ||
        exception.exceptionType === 'holiday' ||
        exception.exceptionType === 'planned-leave'
      ) {
        dayExpectedMinutes = 0
      } else {
        dayExpectedMinutes =
          exception.expectedWorkMinutes !== undefined && exception.expectedWorkMinutes > 0
            ? exception.expectedWorkMinutes
            : baselineDailyMinutes
      }
    } else if (workingDaySet.has(getUtcDayOfWeek(cursorDate))) {
      dayExpectedMinutes = baselineDailyMinutes
    }

    if (dayExpectedMinutes > 0) {
      projectedWorkdays += 1
      accumulatedMinutes += dayExpectedMinutes
      if (accumulatedMinutes >= remainingMinutes) {
        return {
          mode,
          status: 'projected',
          estimatedCompletionDate: cursorDate,
          remainingMinutes,
          remainingWorkdays: projectedWorkdays,
          expectedDailyMinutes: baselineDailyMinutes,
          methodologyLabel,
          message: `Estimated in ${projectedWorkdays} upcoming working day${projectedWorkdays === 1 ? '' : 's'} (${methodologyLabel.toLowerCase()}).`,
          historyDaysUsed: eligibleHistoryDays.length,
        }
      }
    }

    cursorDate = shiftDateKeyDays(cursorDate, 1)
  }

  return {
    mode,
    status: 'unavailable',
    estimatedCompletionDate: null,
    remainingMinutes,
    remainingWorkdays: null,
    expectedDailyMinutes: baselineDailyMinutes,
    methodologyLabel,
    message:
      'Completion could not be projected within the 4-year forecast window with your current schedule.',
    historyDaysUsed: eligibleHistoryDays.length,
  }
}

export function computeWeeklyGoalSummary(options: {
  accounting: AttendanceAccountingSummary
  settings: WorkSettings
  todayDateKey: ISODate
}): WeeklyGoalSummary {
  const { accounting, settings, todayDateKey } = options
  const enabled = Boolean(settings.weeklyGoalEnabled && (settings.weeklyGoalHours ?? 0) > 0)
  const targetHours = enabled ? settings.weeklyGoalHours ?? 0 : 0
  const targetMinutes = Math.round(targetHours * 60)

  const currentBounds = getWeekBoundsForDateKey(todayDateKey)
  const weekByStart = new Map(
    accounting.weeklyAggregates.map((week) => [week.weekStart, week]),
  )
  const currentWeekAgg = weekByStart.get(currentBounds.weekStart)
  const currentWeekCreditedMinutes = currentWeekAgg
    ? roundToSummaryMinutes(currentWeekAgg.creditedMilliseconds)
    : 0
  const currentWeekRemainingMinutes =
    targetMinutes > 0 ? Math.max(0, targetMinutes - currentWeekCreditedMinutes) : 0
  const currentWeekAchievementPercent =
    targetMinutes > 0 ? (currentWeekCreditedMinutes / targetMinutes) * 100 : null

  const historyMap = new Map<ISODate, WeeklyGoalHistoryItem>()
  historyMap.set(currentBounds.weekStart, {
    weekStart: currentBounds.weekStart,
    weekEnd: currentBounds.weekEnd,
    creditedMinutes: currentWeekCreditedMinutes,
    targetMinutes,
    remainingMinutes: currentWeekRemainingMinutes,
    achievementPercent: currentWeekAchievementPercent,
    activeDays: currentWeekAgg?.activeDays ?? 0,
  })

  for (const week of accounting.weeklyAggregates) {
    if (historyMap.has(week.weekStart)) continue
    const creditedMins = roundToSummaryMinutes(week.creditedMilliseconds)
    historyMap.set(week.weekStart, {
      weekStart: week.weekStart,
      weekEnd: week.weekEnd,
      creditedMinutes: creditedMins,
      targetMinutes,
      remainingMinutes: targetMinutes > 0 ? Math.max(0, targetMinutes - creditedMins) : 0,
      achievementPercent: targetMinutes > 0 ? (creditedMins / targetMinutes) * 100 : null,
      activeDays: week.activeDays,
    })
  }

  const history = Array.from(historyMap.values())
    .sort((left, right) => right.weekStart.localeCompare(left.weekStart))
    .slice(0, 8)

  return {
    enabled,
    targetHours,
    targetMinutes,
    currentWeekStart: currentBounds.weekStart,
    currentWeekEnd: currentBounds.weekEnd,
    currentWeekCreditedMinutes,
    currentWeekRemainingMinutes,
    currentWeekAchievementPercent,
    history,
  }
}

export function computeProgressInsights(options: {
  accounting: AttendanceAccountingSummary
  settings: WorkSettings
  exceptions: ScheduleException[]
  weeklyGoal: WeeklyGoalSummary
  prediction: CompletionPrediction
  todayDateKey: ISODate
}): ProgressInsightsSummary {
  const { accounting, settings, exceptions, weeklyGoal, prediction, todayDateKey } = options

  const totalCreditedMinutes = roundToSummaryMinutes(accounting.totalCreditedMilliseconds)
  const averageMinutesPerWorkday =
    accounting.activeDays > 0 ? Math.round(totalCreditedMinutes / accounting.activeDays) : null

  const averageWeeklyMinutes =
    accounting.weeklyAggregates.length > 0
      ? Math.round(totalCreditedMinutes / accounting.weeklyAggregates.length)
      : null

  let bestWorkday: DailyAttendanceAggregate | null = null
  for (const day of accounting.dailyAggregates) {
    if (!bestWorkday || day.creditedMilliseconds > bestWorkday.creditedMilliseconds) {
      bestWorkday = day
    }
  }

  const monthlyMap = new Map<string, MonthlyAggregate>()
  for (const day of accounting.dailyAggregates) {
    const monthKey = day.workDate.slice(0, 7)
    const minutes = roundToSummaryMinutes(day.creditedMilliseconds)
    const existing = monthlyMap.get(monthKey)
    if (existing) {
      existing.activeDays += 1
      existing.sessionCount += day.sessionCount
      existing.creditedMinutes += minutes
    } else {
      monthlyMap.set(monthKey, {
        monthKey,
        activeDays: 1,
        sessionCount: day.sessionCount,
        creditedMinutes: minutes,
      })
    }
  }

  const monthlyAggregates = Array.from(monthlyMap.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey),
  )

  const currentMonthKey = todayDateKey.slice(0, 7)
  const previousMonthKey = getPreviousMonthKey(currentMonthKey)
  const currentMonthMinutes = monthlyMap.get(currentMonthKey)?.creditedMinutes ?? 0
  const previousMonthMinutes = monthlyMap.get(previousMonthKey)?.creditedMinutes ?? 0

  const monthComparison: MonthComparison = {
    currentMonthKey,
    previousMonthKey,
    currentMonthMinutes,
    previousMonthMinutes,
    differenceMinutes: currentMonthMinutes - previousMonthMinutes,
    isCurrentMonthPartial: true,
  }

  // Projected cumulative planned minutes from internshipStartDate up to todayDateKey
  // (only when internshipStartDate <= todayDateKey and scheduled daily minutes > 0).
  let projectedCumulativeMinutes: number | null = null
  const dailyPlannedMinutes = computeScheduledDailyMinutes(settings)
  if (
    settings.internshipStartDate &&
    settings.internshipStartDate <= todayDateKey &&
    dailyPlannedMinutes > 0 &&
    settings.workingDays.length > 0
  ) {
    const workingSet = new Set(settings.workingDays)
    const exMap = new Map(exceptions.map((e) => [e.exceptionDate, e]))
    let cursor = settings.internshipStartDate
    let planned = 0
    for (let i = 0; i < MAX_FORECAST_CALENDAR_DAYS && cursor <= todayDateKey; i += 1) {
      const ex = exMap.get(cursor)
      if (ex) {
        if (ex.exceptionType === 'custom-workday' || ex.exceptionType === 'adjusted-schedule') {
          planned +=
            ex.expectedWorkMinutes !== undefined && ex.expectedWorkMinutes > 0
              ? ex.expectedWorkMinutes
              : dailyPlannedMinutes
        }
      } else if (workingSet.has(getUtcDayOfWeek(cursor))) {
        planned += dailyPlannedMinutes
      }
      cursor = shiftDateKeyDays(cursor, 1)
    }
    projectedCumulativeMinutes = accounting.hasTarget
      ? Math.min(Math.round(accounting.requiredHours * 60), planned)
      : planned
  }

  const observations: string[] = []
  if (weeklyGoal.currentWeekCreditedMinutes > 0) {
    observations.push(
      `You recorded ${formatCreditedHoursMinutes(weeklyGoal.currentWeekCreditedMinutes * 60_000)} of credited work this week.`,
    )
  }
  if (accounting.hasTarget && accounting.remainingMilliseconds > 0) {
    observations.push(
      `You have ${formatCreditedHoursMinutes(accounting.remainingMilliseconds)} remaining toward your ${accounting.requiredHours}h OJT target.`,
    )
  }
  if (prediction.status === 'projected' && prediction.remainingWorkdays !== null) {
    observations.push(
      `Your current projection estimates completion in approximately ${prediction.remainingWorkdays} working day${prediction.remainingWorkdays === 1 ? '' : 's'}.`,
    )
  }

  return {
    averageMinutesPerWorkday,
    averageWeeklyMinutes,
    bestWorkday,
    monthlyAggregates,
    monthComparison,
    projectedCumulativeMinutes,
    actualCumulativeMinutes: totalCreditedMinutes,
    observations,
  }
}
