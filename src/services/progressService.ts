import { database } from '../database/database'
import type {
  AttendanceSession,
  BreakEvent,
  EntityId,
  ISODate,
  Profile,
  ScheduleException,
  WorkSettings,
} from '../types/domain'
import {
  resolveSessionWorkDate,
  summarizeAttendanceAccounting,
  type AttendanceAccountingSummary,
} from '../utils/attendanceAccounting'
import { getLocalDateKey } from '../utils/dateTime'
import {
  computeProgressInsights,
  computeWeeklyGoalSummary,
  predictOjtCompletion,
  type CompletionPrediction,
  type PredictionMode,
  type ProgressInsightsSummary,
  type WeeklyGoalSummary,
} from '../utils/progressIntelligence'
import { listScheduleExceptions } from './scheduleExceptionService'

export interface ProgressQueryInput {
  fromDate?: ISODate
  toDate?: ISODate
  predictionMode?: PredictionMode
}

export interface ProgressReportData {
  profile: Profile
  settings: WorkSettings
  overall: AttendanceAccountingSummary
  period: AttendanceAccountingSummary
  exceptions: ScheduleException[]
  prediction: CompletionPrediction
  weeklyGoal: WeeklyGoalSummary
  insights: ProgressInsightsSummary
  hasDateFilter: boolean
  hasInvalidDateRange: boolean
  activeSession?: AttendanceSession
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

export async function getProgressReport(
  input: ProgressQueryInput = {},
): Promise<ProgressReportData | undefined> {
  const profile = await database.profiles.orderBy('createdAt').first()
  if (!profile) return undefined
  const settings = await database.workSettings.where('profileId').equals(profile.id).first()
  if (!settings) return undefined

  const fromDate = input.fromDate?.trim() || undefined
  const toDate = input.toDate?.trim() || undefined
  const hasDateFilter = Boolean(fromDate || toDate)
  const hasInvalidDateRange = Boolean(fromDate && toDate && fromDate > toDate)

  const [allSessions, exceptions] = await Promise.all([
    database.attendanceSessions.where('profileId').equals(profile.id).toArray(),
    listScheduleExceptions(profile.id),
  ])

  const sessionIds = allSessions.map((session) => session.id)
  const allBreaks = sessionIds.length
    ? await database.breakEvents.where('attendanceSessionId').anyOf(sessionIds).toArray()
    : []
  const breaksBySession = groupBreaksBySession(allBreaks)
  const timezone = settings.timezone || 'Asia/Manila'
  const todayDateKey = getLocalDateKey(Date.now(), timezone)

  const overall = summarizeAttendanceAccounting(allSessions, breaksBySession, {
    timezone,
    requiredHours: settings.requiredHours,
    todayDateKey,
  })

  const activeSession = allSessions.find((session) => session.status === 'in-progress')

  let period = overall
  if (hasInvalidDateRange) {
    period = summarizeAttendanceAccounting([], new Map(), {
      timezone,
      requiredHours: settings.requiredHours,
      todayDateKey,
    })
  } else if (hasDateFilter) {
    const filteredSessions = allSessions.filter((session) => {
      const resolvedDate = resolveSessionWorkDate(session, timezone)
      if (fromDate && resolvedDate < fromDate) return false
      if (toDate && resolvedDate > toDate) return false
      return true
    })
    period = summarizeAttendanceAccounting(filteredSessions, breaksBySession, {
      timezone,
      requiredHours: settings.requiredHours,
      todayDateKey,
    })
  }

  const prediction = predictOjtCompletion({
    accounting: overall,
    settings,
    exceptions,
    todayDateKey,
    mode: input.predictionMode ?? 'planned-schedule',
  })

  const weeklyGoal = computeWeeklyGoalSummary({
    accounting: overall,
    settings,
    todayDateKey,
  })

  const insights = computeProgressInsights({
    accounting: overall,
    settings,
    exceptions,
    weeklyGoal,
    prediction,
    todayDateKey,
  })

  return {
    profile,
    settings,
    overall,
    period,
    exceptions,
    prediction,
    weeklyGoal,
    insights,
    hasDateFilter,
    hasInvalidDateRange,
    activeSession,
  }
}
