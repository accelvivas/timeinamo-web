import { database } from '../database/database'
import type { ActivityLog, AttendanceSession, BreakEvent, Profile, WorkSettings } from '../types/domain'
import { summarizeAttendanceAccounting } from '../utils/attendanceAccounting'
import { getLocalDateKey, parseInstant } from '../utils/dateTime'
import { roundToSummaryMinutes, selectSessionDurations } from '../utils/sessionDuration'

export interface DashboardActivity {
  id: string
  kind: 'attendance' | 'activity'
  title: string
  detail: string
  timestamp: string
}

export interface DashboardData {
  profile: Profile
  settings: WorkSettings
  activeSession?: AttendanceSession
  activeBreakEvents: BreakEvent[]
  todayCompletedMilliseconds: number
  totalCreditedMilliseconds: number
  completedToday: boolean
  hideSensitiveProfile: boolean
  recentActivities: DashboardActivity[]
}

function formatSummaryDuration(milliseconds: number) {
  const minutes = roundToSummaryMinutes(milliseconds)
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return `${hours}h ${remainingMinutes}m credited`
}

function toAttendanceActivity(session: AttendanceSession, breakEvents: BreakEvent[]): DashboardActivity {
  const duration = selectSessionDurations(session, breakEvents)
  return {
    id: session.id,
    kind: 'attendance',
    title: 'Attendance session completed',
    detail: formatSummaryDuration(duration.creditedMilliseconds),
    timestamp: session.timeOut ?? session.timeIn,
  }
}

function toJournalActivity(log: ActivityLog): DashboardActivity {
  return {
    id: log.id,
    kind: 'activity',
    title: log.title,
    detail: 'Journal activity',
    timestamp: log.updatedAt,
  }
}

export async function getDashboardData(): Promise<DashboardData | undefined> {
  const profile = await database.profiles.orderBy('createdAt').first()
  if (!profile) return undefined
  const settings = await database.workSettings.where('profileId').equals(profile.id).first()
  if (!settings) return undefined

  const sessions = await database.attendanceSessions.where('profileId').equals(profile.id).toArray()
  const sessionIds = sessions.map((session) => session.id)
  const breakEvents = sessionIds.length
    ? await database.breakEvents.where('attendanceSessionId').anyOf(sessionIds).toArray()
    : []
  const activityLogs = await database.activityLogs.where('profileId').equals(profile.id).toArray()
  const breaksBySession = new Map<string, BreakEvent[]>()
  for (const event of breakEvents) {
    const events = breaksBySession.get(event.attendanceSessionId) ?? []
    events.push(event)
    breaksBySession.set(event.attendanceSessionId, events)
  }

  const today = getLocalDateKey(Date.now(), settings.timezone)
  const completedSessions = sessions.filter((session) => session.status === 'completed')
  const activeSession = sessions.find((session) => session.status === 'in-progress')
  const accounting = summarizeAttendanceAccounting(sessions, breaksBySession, {
    timezone: settings.timezone,
    requiredHours: settings.requiredHours,
    todayDateKey: today,
  })

  const recentActivities = [
    ...completedSessions.map((session) => toAttendanceActivity(session, breaksBySession.get(session.id) ?? [])),
    ...activityLogs.map(toJournalActivity),
  ]
    .filter((activity) => parseInstant(activity.timestamp) !== null)
    .sort((left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp))
    .slice(0, 5)

  const appSettings = await database.appSettings.get('app')

  return {
    profile,
    settings,
    activeSession,
    activeBreakEvents: activeSession ? breaksBySession.get(activeSession.id) ?? [] : [],
    todayCompletedMilliseconds: accounting.todayCompletedMilliseconds,
    totalCreditedMilliseconds: accounting.totalCreditedMilliseconds,
    completedToday: accounting.completedToday,
    hideSensitiveProfile: Boolean(appSettings?.hideSensitiveProfile),
    recentActivities,
  }
}
