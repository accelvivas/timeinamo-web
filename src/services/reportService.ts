import { database } from '../database/database'
import type { AttendanceSession, BreakEvent, EntityId, ISODate } from '../types/domain'
import type {
  AccomplishmentDayGroup,
  AccomplishmentPeriodPreset,
  AccomplishmentReportData,
  DtrPeriodPreset,
  DtrReportData,
  DtrReportRow,
  ReportContextData,
  ReportSourceFilter,
} from '../types/reports'
import {
  getWeekBoundsForDateKey,
  resolveSessionWorkDate,
  summarizeAttendanceAccounting,
} from '../utils/attendanceAccounting'
import {
  buildMonthCalendarGrid,
  parseDateKeyToYearMonth,
  shiftDateKeyDays,
} from '../utils/attendanceCalendar'
import { getLocalDateKey, parseInstant, spansMultipleLocalDates } from '../utils/dateTime'
import { selectSessionDurations } from '../utils/sessionDuration'

export function getDayOfWeekLabel(dateKey: ISODate): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return ''
  const utcNoon = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0),
  )
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(utcNoon)
}

export function resolvePeriodRange(
  preset: DtrPeriodPreset | AccomplishmentPeriodPreset,
  anchorDate: ISODate,
  customStart: ISODate,
  customEnd: ISODate,
): { start: ISODate; end: ISODate; invalid: boolean } {
  if (preset === 'daily') {
    return { start: anchorDate, end: anchorDate, invalid: !anchorDate }
  }
  if (preset === 'weekly') {
    const bounds = getWeekBoundsForDateKey(anchorDate)
    return { start: bounds.weekStart, end: bounds.weekEnd, invalid: !anchorDate }
  }
  if (preset === 'monthly') {
    const { year, month } = parseDateKeyToYearMonth(anchorDate)
    const grid = buildMonthCalendarGrid(year, month)
    return { start: grid.monthStartDate, end: grid.monthEndDate, invalid: !anchorDate }
  }
  if (!customStart || !customEnd || customStart > customEnd) {
    return { start: customStart, end: customEnd, invalid: true }
  }
  return { start: customStart, end: customEnd, invalid: false }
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

export async function loadReportContext(): Promise<ReportContextData | undefined> {
  const profile = await database.profiles.orderBy('createdAt').first()
  if (!profile) return undefined
  const settings = await database.workSettings.where('profileId').equals(profile.id).first()
  if (!settings) return undefined
  const appSettings = await database.appSettings.get('app')
  return {
    profile,
    settings,
    timeFormat: appSettings?.preferredTimeFormat ?? '12-hour',
  }
}

function matchesSourceFilter(session: AttendanceSession, filter: ReportSourceFilter): boolean {
  const method = session.entryMethod ?? session.source
  if (filter === 'completed') return session.status === 'completed'
  if (filter === 'manual') return method === 'manual'
  if (filter === 'timer') return method === 'timer'
  return true
}

function buildRemarks(session: AttendanceSession, isOvernight: boolean): string {
  const parts: string[] = []
  if (session.status !== 'completed') parts.push('Unfinished session (excluded from totals)')
  if (session.isAdjusted) parts.push('Adjusted')
  if (isOvernight) parts.push('Overnight shift')
  if (session.workDescription) parts.push(session.workDescription)
  return parts.join(' · ')
}

export async function buildDtrReport(options: {
  context: ReportContextData
  periodStart: ISODate
  periodEnd: ISODate
  sourceFilter: ReportSourceFilter
  reportTitle?: string
}): Promise<DtrReportData> {
  const { context, periodStart, periodEnd, sourceFilter } = options
  const timezone = context.settings.timezone || 'Asia/Manila'
  const profileId = context.profile.id

  // Load period sessions via indexed [profileId+workDate] with +/-1 day pad for timezone safety.
  const paddedStart = shiftDateKeyDays(periodStart, -1)
  const paddedEnd = shiftDateKeyDays(periodEnd, 1)

  const [rangeSessions, allSessions] = await Promise.all([
    database.attendanceSessions
      .where('[profileId+workDate]')
      .between([profileId, paddedStart], [profileId, paddedEnd], true, true)
      .toArray(),
    database.attendanceSessions.where('profileId').equals(profileId).toArray(),
  ])

  const allSessionIds = allSessions.map((s) => s.id)
  const allBreaks = allSessionIds.length
    ? await database.breakEvents.where('attendanceSessionId').anyOf(allSessionIds).toArray()
    : []
  const breaksBySession = groupBreaksBySession(allBreaks)

  // Overall OJT progress computed via the exact same shared accounting service.
  const overall = summarizeAttendanceAccounting(allSessions, breaksBySession, {
    timezone,
    requiredHours: context.settings.requiredHours,
    todayDateKey: getLocalDateKey(Date.now(), timezone),
  })

  const periodSessions = rangeSessions
    .filter((session) => {
      const workDate = resolveSessionWorkDate(session, timezone)
      return workDate >= periodStart && workDate <= periodEnd && matchesSourceFilter(session, sourceFilter)
    })
    .sort((left, right) => {
      const leftDate = resolveSessionWorkDate(left, timezone)
      const rightDate = resolveSessionWorkDate(right, timezone)
      if (leftDate !== rightDate) return leftDate.localeCompare(rightDate)
      return (parseInstant(left.timeIn) ?? 0) - (parseInstant(right.timeIn) ?? 0)
    })

  const periodAccounting = summarizeAttendanceAccounting(periodSessions, breaksBySession, {
    timezone,
    requiredHours: context.settings.requiredHours,
  })

  const unfinishedSessions = periodSessions.filter((s) => s.status !== 'completed')

  const rows: DtrReportRow[] = periodSessions.map((session) => {
    const workDate = resolveSessionWorkDate(session, timezone)
    const breaks = breaksBySession.get(session.id) ?? []
    const isCompleted = session.status === 'completed'
    const durations = isCompleted
      ? selectSessionDurations(session, breaks)
      : { grossMilliseconds: 0, unpaidBreakMilliseconds: 0, creditedMilliseconds: 0, hasInvalidTimestamps: false }
    const isOvernight = spansMultipleLocalDates(session.timeIn, session.timeOut, timezone)
    const method = session.entryMethod ?? session.source

    return {
      sessionId: session.id,
      workDate,
      dayOfWeek: getDayOfWeekLabel(workDate),
      timeInIso: session.timeIn,
      ...(session.timeOut ? { timeOutIso: session.timeOut } : {}),
      elapsedMilliseconds: durations.grossMilliseconds,
      breakMilliseconds: durations.unpaidBreakMilliseconds,
      creditedMilliseconds: durations.creditedMilliseconds,
      entrySource: method === 'manual' ? 'Manual Entry' : 'Local Timer',
      status: isCompleted ? 'Completed' : 'In Progress (Excluded)',
      isAdjusted: session.isAdjusted,
      isOvernight,
      remarks: buildRemarks(session, isOvernight),
    }
  })

  return {
    header: {
      reportTitle: options.reportTitle ?? 'Daily Time Record',
      profileName: context.profile.fullName,
      companyName: context.profile.companyName,
      department: context.profile.department,
      periodStart,
      periodEnd,
      generatedAtIso: new Date().toISOString(),
      timezone,
    },
    rows,
    periodSummary: {
      recordedWorkdays: periodAccounting.activeDays,
      completedSessions: periodAccounting.completedSessionCount,
      unfinishedSessions: unfinishedSessions.length,
      totalElapsedMilliseconds: periodAccounting.totalGrossMilliseconds,
      totalBreakMilliseconds: periodAccounting.totalBreakMilliseconds,
      totalCreditedMilliseconds: periodAccounting.totalCreditedMilliseconds,
    },
    ojtProgress: {
      hasTarget: overall.hasTarget,
      requiredHours: overall.requiredHours,
      overallCreditedMilliseconds: overall.totalCreditedMilliseconds,
      remainingMilliseconds: overall.remainingMilliseconds,
      completionPercent: overall.completionPercent,
    },
    hasUnfinishedSessions: unfinishedSessions.length > 0,
    unfinishedSessions,
  }
}

export async function buildAccomplishmentReport(options: {
  context: ReportContextData
  periodStart: ISODate
  periodEnd: ISODate
  reportTitle?: string
}): Promise<AccomplishmentReportData> {
  const { context, periodStart, periodEnd } = options
  const timezone = context.settings.timezone || 'Asia/Manila'
  const profileId = context.profile.id

  const paddedStart = shiftDateKeyDays(periodStart, -1)
  const paddedEnd = shiftDateKeyDays(periodEnd, 1)

  const [logs, rangeSessions] = await Promise.all([
    database.activityLogs
      .where('[profileId+activityDate]')
      .between([profileId, periodStart], [profileId, periodEnd], true, true)
      .toArray(),
    database.attendanceSessions
      .where('[profileId+workDate]')
      .between([profileId, paddedStart], [profileId, paddedEnd], true, true)
      .toArray(),
  ])

  const periodSessions = rangeSessions.filter((session) => {
    const workDate = resolveSessionWorkDate(session, timezone)
    return workDate >= periodStart && workDate <= periodEnd
  })

  const sessionIds = periodSessions.map((s) => s.id)
  const breakEvents = sessionIds.length
    ? await database.breakEvents.where('attendanceSessionId').anyOf(sessionIds).toArray()
    : []
  const breaksBySession = groupBreaksBySession(breakEvents)
  const sessionById = new Map(periodSessions.map((s) => [s.id, s]))

  const periodAccounting = summarizeAttendanceAccounting(periodSessions, breaksBySession, {
    timezone,
    requiredHours: context.settings.requiredHours,
  })
  const dailyAttendanceByDate = new Map(
    periodAccounting.dailyAggregates.map((agg) => [agg.workDate, agg]),
  )

  const logsByDate = new Map<ISODate, typeof logs>()
  for (const log of logs) {
    const existing = logsByDate.get(log.activityDate)
    if (existing) existing.push(log)
    else logsByDate.set(log.activityDate, [log])
  }

  const allDatesSet = new Set<ISODate>([
    ...logsByDate.keys(),
    ...dailyAttendanceByDate.keys(),
  ])
  const sortedDates = Array.from(allDatesSet).sort((a, b) => a.localeCompare(b))

  let daysWithJournalEntries = 0
  let totalActivities = 0
  let datesWithoutJournalCount = 0

  const days: AccomplishmentDayGroup[] = sortedDates.map((date) => {
    const dayLogs = [...(logsByDate.get(date) ?? [])].sort(
      (left, right) => (parseInstant(left.createdAt) ?? 0) - (parseInstant(right.createdAt) ?? 0),
    )
    const attendanceAgg = dailyAttendanceByDate.get(date)
    if (dayLogs.length > 0) {
      daysWithJournalEntries += 1
      totalActivities += dayLogs.length
    } else if (attendanceAgg) {
      datesWithoutJournalCount += 1
    }

    return {
      date,
      dayOfWeek: getDayOfWeekLabel(date),
      entries: dayLogs.map((log) => ({
        log,
        linkedSession: log.attendanceSessionId
          ? sessionById.get(log.attendanceSessionId)
          : undefined,
      })),
      creditedAttendanceMilliseconds: attendanceAgg?.creditedMilliseconds ?? 0,
      hasAttendanceRecord: Boolean(attendanceAgg),
    }
  })

  return {
    header: {
      reportTitle: options.reportTitle ?? 'Accomplishment Report',
      profileName: context.profile.fullName,
      companyName: context.profile.companyName,
      department: context.profile.department,
      periodStart,
      periodEnd,
      generatedAtIso: new Date().toISOString(),
      timezone,
    },
    days,
    summary: {
      daysWithJournalEntries,
      totalActivities,
      totalCompletedAttendanceMilliseconds: periodAccounting.totalCreditedMilliseconds,
      datesWithoutJournalCount,
    },
    isEmpty: days.length === 0,
  }
}
