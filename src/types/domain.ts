export type EntityId = string
export type ISODate = string
export type ISODateTime = string
export type LocalTime = string

export interface Profile {
  id: EntityId
  fullName: string
  companyName?: string
  department?: string
  avatarDataUrl?: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface WorkSettings {
  id: EntityId
  profileId: EntityId
  requiredHours: number
  internshipStartDate?: ISODate
  workStart: LocalTime
  workEnd: LocalTime
  workingDays: number[]
  defaultBreakMinutes: number
  breakPolicy?: BreakPolicy
  timezone: string
  weeklyGoalEnabled?: boolean
  weeklyGoalHours?: number
}

export type ScheduleExceptionType =
  | 'nonworking-day'
  | 'holiday'
  | 'planned-leave'
  | 'custom-workday'
  | 'adjusted-schedule'

export interface ScheduleException {
  id: EntityId
  profileId: EntityId
  exceptionDate: ISODate
  exceptionType: ScheduleExceptionType
  expectedWorkMinutes?: number
  customWorkStart?: LocalTime
  customWorkEnd?: LocalTime
  notes?: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export type BreakPolicy = 'none' | 'fixed-30' | 'fixed-60' | 'custom'

export type AttendanceStatus = 'in-progress' | 'completed'
export type AttendanceSource = 'timer' | 'manual'
export type BreakDeductionMode = 'tracked' | 'configured'
export type AttendanceReviewFlag =
  | 'wall-clock-discontinuity'
  | 'time-out-before-time-in'
  | 'invalid-timestamp'

export interface AttendanceSession {
  id: EntityId
  profileId: EntityId
  workDate: ISODate
  timeIn: ISODateTime
  timeOut?: ISODateTime
  breakMinutes: number
  creditedMinutes?: number
  status: AttendanceStatus
  source: AttendanceSource
  entryMethod?: AttendanceSource
  isAdjusted: boolean
  reviewFlags?: AttendanceReviewFlag[]
  breakDeductionMode?: BreakDeductionMode
  reviewedAt?: ISODateTime
  workDescription?: string
  notes?: string
  createdAt?: ISODateTime
  updatedAt?: ISODateTime
  clientRequestId?: string
}

export type BreakEventStatus = 'open' | 'closed'
export type BreakType = 'unpaid' | 'paid'
export type BreakReviewFlag = 'end-before-start' | 'missing-end-time' | 'outside-session'

export interface BreakEvent {
  id: EntityId
  attendanceSessionId: EntityId
  startTime: ISODateTime
  endTime?: ISODateTime
  status: BreakEventStatus
  breakType?: BreakType
  reviewFlags?: BreakReviewFlag[]
  resolvedAt?: ISODateTime
}

export interface BreakEventSnapshot {
  id: EntityId
  startTime: ISODateTime
  endTime?: ISODateTime
  status: BreakEventStatus
}

export type AttendanceCorrectionValues = Partial<
  Pick<
    AttendanceSession,
    'workDate' | 'timeIn' | 'timeOut' | 'breakMinutes' | 'status' | 'breakDeductionMode' | 'reviewFlags'
  >
> & {
  breaks?: BreakEventSnapshot[]
  grossMilliseconds?: number
  unpaidBreakMilliseconds?: number
  creditedMilliseconds?: number
}

export type AttendanceCorrectionSource =
  | 'manual-correction'
  | 'session-recovery'
  | 'manual-edit'
  | 'deletion-tombstone'

export interface AttendanceCorrection {
  id: EntityId
  attendanceSessionId: EntityId
  previousValues: AttendanceCorrectionValues
  updatedValues: AttendanceCorrectionValues
  reason: string
  correctedAt: ISODateTime
  actorLabel?: string
  clientRequestId?: string
  correctionSource?: AttendanceCorrectionSource
  action?: 'edit' | 'delete'
}

export interface ActivityLog {
  id: EntityId
  profileId: EntityId
  activityDate: ISODate
  title: string
  description: string
  notes: string
  category?: string
  attendanceSessionId?: EntityId
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface JournalDraft {
  id: string
  profileId: EntityId
  targetLogId?: EntityId
  activityDate: ISODate
  title: string
  description: string
  notes: string
  category?: string
  attendanceSessionId?: EntityId
  baseUpdatedAt?: ISODateTime
  savedAt: ISODateTime
}

export interface JournalCategory {
  id: EntityId
  profileId: EntityId
  name: string
  archived: boolean
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export interface JournalTemplate {
  id: EntityId
  profileId: EntityId
  name: string
  defaultTitle: string
  defaultDescription: string
  defaultNotes: string
  defaultCategory?: string
  createdAt: ISODateTime
  updatedAt: ISODateTime
}

export type AppLockMode = 'on-launch' | 'inactivity-5m' | 'inactivity-15m' | 'on-background'
export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export interface AppSettings {
  id: 'app'
  onboardingCompleted: boolean
  preferredDateFormat: string
  preferredTimeFormat: '12-hour' | '24-hour'
  themePreference?: ThemePreference
  appLockEnabled?: boolean
  appLockMode?: AppLockMode
  pinHashBase64?: string
  pinSaltBase64?: string
  hideSensitiveProfile?: boolean
}
