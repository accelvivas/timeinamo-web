import type { ActivityLog, AttendanceSession, ISODate, Profile, WorkSettings } from './domain'

export type ReportDocumentKind = 'dtr' | 'accomplishment'
export type DtrPeriodPreset = 'daily' | 'weekly' | 'monthly' | 'custom'
export type AccomplishmentPeriodPreset = 'daily' | 'weekly' | 'custom'
export type ReportSourceFilter = 'all' | 'completed' | 'manual' | 'timer'

export const REPORT_INTEGRITY_NOTE =
  'Generated from locally stored TimeInamo records. Manual entries are user-provided and are not independently verified.'

export interface ReportHeaderMetadata {
  reportTitle: string
  profileName: string
  companyName?: string
  department?: string
  periodStart: ISODate
  periodEnd: ISODate
  generatedAtIso: string
  timezone: string
}

export interface DtrReportRow {
  sessionId: string
  workDate: ISODate
  dayOfWeek: string
  timeInIso: string
  timeOutIso?: string
  elapsedMilliseconds: number
  breakMilliseconds: number
  creditedMilliseconds: number
  entrySource: 'Manual Entry' | 'Local Timer'
  status: 'Completed' | 'In Progress (Excluded)'
  isAdjusted: boolean
  isOvernight: boolean
  remarks: string
}

export interface DtrReportData {
  header: ReportHeaderMetadata
  rows: DtrReportRow[]
  periodSummary: {
    recordedWorkdays: number
    completedSessions: number
    unfinishedSessions: number
    totalElapsedMilliseconds: number
    totalBreakMilliseconds: number
    totalCreditedMilliseconds: number
  }
  ojtProgress: {
    hasTarget: boolean
    requiredHours: number
    overallCreditedMilliseconds: number
    remainingMilliseconds: number
    completionPercent: number | null
  }
  hasUnfinishedSessions: boolean
  unfinishedSessions: AttendanceSession[]
}

export interface AccomplishmentDayGroup {
  date: ISODate
  dayOfWeek: string
  entries: Array<{
    log: ActivityLog
    linkedSession?: AttendanceSession
  }>
  creditedAttendanceMilliseconds: number
  hasAttendanceRecord: boolean
}

export interface AccomplishmentReportData {
  header: ReportHeaderMetadata
  days: AccomplishmentDayGroup[]
  summary: {
    daysWithJournalEntries: number
    totalActivities: number
    totalCompletedAttendanceMilliseconds: number
    datesWithoutJournalCount: number
  }
  isEmpty: boolean
}

export interface ReportContextData {
  profile: Profile
  settings: WorkSettings
  timeFormat: '12-hour' | '24-hour'
}
