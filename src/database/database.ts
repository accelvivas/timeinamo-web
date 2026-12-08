import Dexie, { type EntityTable } from 'dexie'
import type {
  ActivityLog,
  AppSettings,
  AttendanceCorrection,
  AttendanceSession,
  BreakEvent,
  JournalCategory,
  JournalDraft,
  JournalTemplate,
  Profile,
  ScheduleException,
  WorkSettings,
} from '../types/domain'

class TimeInamoDatabase extends Dexie {
  profiles!: EntityTable<Profile, 'id'>
  workSettings!: EntityTable<WorkSettings, 'id'>
  attendanceSessions!: EntityTable<AttendanceSession, 'id'>
  attendanceCorrections!: EntityTable<AttendanceCorrection, 'id'>
  activityLogs!: EntityTable<ActivityLog, 'id'>
  appSettings!: EntityTable<AppSettings, 'id'>
  breakEvents!: EntityTable<BreakEvent, 'id'>
  journalDrafts!: EntityTable<JournalDraft, 'id'>
  scheduleExceptions!: EntityTable<ScheduleException, 'id'>
  journalCategories!: EntityTable<JournalCategory, 'id'>
  journalTemplates!: EntityTable<JournalTemplate, 'id'>

  constructor() {
    super('timeinamo')

    // Keep each schema version additive and add upgrade functions when data
    // transformations are required. Never remove a version in a shipped app.
    this.version(1).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], status, timeIn, timeOut, source, isAdjusted',
      attendanceCorrections: 'id, attendanceSessionId, correctedAt',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], createdAt, updatedAt',
      appSettings: 'id',
    })

    // Version 2 is additive. Existing attendance rows are intentionally left
    // unchanged and selectors provide their backwards-compatible defaults.
    this.version(2).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], status, timeIn, timeOut, source, isAdjusted',
      attendanceCorrections: 'id, attendanceSessionId, correctedAt',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], createdAt, updatedAt',
      appSettings: 'id',
      breakEvents: 'id, attendanceSessionId, status, startTime, endTime, [attendanceSessionId+status]',
    })

    // Version 3 is additive: adds chronological pagination index on sessions
    // ([profileId+timeIn]) and audit history / deduplication indexes on
    // attendanceCorrections. Existing rows are preserved without mutation.
    this.version(3).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], [profileId+timeIn], status, timeIn, timeOut, source, isAdjusted',
      attendanceCorrections:
        'id, attendanceSessionId, correctedAt, [attendanceSessionId+correctedAt], clientRequestId',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], createdAt, updatedAt',
      appSettings: 'id',
      breakEvents: 'id, attendanceSessionId, status, startTime, endTime, [attendanceSessionId+status]',
    })

    // Version 4 is additive: adds optional attendanceSessionId index on
    // activityLogs and a dedicated journalDrafts store for durable offline
    // draft autosave. Existing rows remain untouched.
    this.version(4).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], [profileId+timeIn], status, timeIn, timeOut, source, isAdjusted',
      attendanceCorrections:
        'id, attendanceSessionId, correctedAt, [attendanceSessionId+correctedAt], clientRequestId',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], attendanceSessionId, createdAt, updatedAt',
      appSettings: 'id',
      breakEvents: 'id, attendanceSessionId, status, startTime, endTime, [attendanceSessionId+status]',
      journalDrafts: 'id, profileId, targetLogId, savedAt',
    })

    // Version 5 is additive: adds clientRequestId index on attendanceSessions
    // for idempotent manual attendance submissions. Existing rows are preserved.
    this.version(5).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], [profileId+timeIn], status, timeIn, timeOut, source, isAdjusted, clientRequestId',
      attendanceCorrections:
        'id, attendanceSessionId, correctedAt, [attendanceSessionId+correctedAt], clientRequestId',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], attendanceSessionId, createdAt, updatedAt',
      appSettings: 'id',
      breakEvents: 'id, attendanceSessionId, status, startTime, endTime, [attendanceSessionId+status]',
      journalDrafts: 'id, profileId, targetLogId, savedAt',
    })

    // Version 6 is additive: adds scheduleExceptions table for personal
    // schedule planning (holidays, nonworking days, custom workdays, adjusted
    // schedules). Existing tables and records remain untouched.
    this.version(6).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], [profileId+timeIn], status, timeIn, timeOut, source, isAdjusted, clientRequestId',
      attendanceCorrections:
        'id, attendanceSessionId, correctedAt, [attendanceSessionId+correctedAt], clientRequestId',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], attendanceSessionId, createdAt, updatedAt',
      appSettings: 'id',
      breakEvents: 'id, attendanceSessionId, status, startTime, endTime, [attendanceSessionId+status]',
      journalDrafts: 'id, profileId, targetLogId, savedAt',
      scheduleExceptions:
        'id, profileId, exceptionDate, &[profileId+exceptionDate], exceptionType',
    })

    // Version 7 is additive: adds journalCategories and journalTemplates tables
    // and indexes activityLogs.category for efficient filtering. Existing data
    // remains untouched.
    this.version(7).stores({
      profiles: 'id, fullName, createdAt, updatedAt',
      workSettings: 'id, &profileId, internshipStartDate, timezone',
      attendanceSessions:
        'id, profileId, workDate, [profileId+workDate], [profileId+timeIn], status, timeIn, timeOut, source, isAdjusted, clientRequestId',
      attendanceCorrections:
        'id, attendanceSessionId, correctedAt, [attendanceSessionId+correctedAt], clientRequestId',
      activityLogs:
        'id, profileId, activityDate, [profileId+activityDate], category, attendanceSessionId, createdAt, updatedAt',
      appSettings: 'id',
      breakEvents: 'id, attendanceSessionId, status, startTime, endTime, [attendanceSessionId+status]',
      journalDrafts: 'id, profileId, targetLogId, savedAt',
      scheduleExceptions:
        'id, profileId, exceptionDate, &[profileId+exceptionDate], exceptionType',
      journalCategories: 'id, profileId, name, archived',
      journalTemplates: 'id, profileId, name, updatedAt',
    })
  }
}

export const database = new TimeInamoDatabase()
