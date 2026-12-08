import { z } from 'zod'
import { isValidAvatarDataUrl } from './profileAvatar'

export const BACKUP_FORMAT_VERSION = 1
export const BACKUP_APP_ID = 'timeinamo-web'
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024 // 10 MB

const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const isoDateTimeString = z
  .string()
  .min(1)
  .refine((val) => Number.isFinite(Date.parse(val)), 'Invalid ISO timestamp')

const profileBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    fullName: z.string().min(1).max(120),
    companyName: z.string().max(120).optional(),
    department: z.string().max(120).optional(),
    avatarDataUrl: z.string().refine(isValidAvatarDataUrl).optional(),
    createdAt: isoDateTimeString,
    updatedAt: isoDateTimeString,
  })
  .strict()

const workSettingsBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    requiredHours: z.number().min(0).max(10_000),
    internshipStartDate: isoDateString.optional(),
    workStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    workEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    defaultBreakMinutes: z.number().int().min(0).max(480),
    breakPolicy: z.enum(['none', 'fixed-30', 'fixed-60', 'custom']).optional(),
    timezone: z.string().min(1).max(100),
    weeklyGoalEnabled: z.boolean().optional(),
    weeklyGoalHours: z.number().min(0).max(168).optional(),
  })
  .strict()

const attendanceSessionBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    workDate: isoDateString,
    timeIn: isoDateTimeString,
    timeOut: isoDateTimeString.optional(),
    breakMinutes: z.number().int().min(0).max(1440),
    creditedMinutes: z.number().int().min(0).max(14400).optional(),
    status: z.enum(['in-progress', 'completed']),
    source: z.enum(['timer', 'manual']),
    entryMethod: z.enum(['timer', 'manual']).optional(),
    isAdjusted: z.boolean(),
    reviewFlags: z
      .array(z.enum(['wall-clock-discontinuity', 'time-out-before-time-in', 'invalid-timestamp']))
      .optional(),
    breakDeductionMode: z.enum(['tracked', 'configured']).optional(),
    reviewedAt: isoDateTimeString.optional(),
    workDescription: z.string().max(500).optional(),
    notes: z.string().max(2000).optional(),
    createdAt: isoDateTimeString.optional(),
    updatedAt: isoDateTimeString.optional(),
    clientRequestId: z.string().max(128).optional(),
  })
  .strict()

const breakEventBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    attendanceSessionId: z.string().min(1).max(128),
    startTime: isoDateTimeString,
    endTime: isoDateTimeString.optional(),
    status: z.enum(['open', 'closed']),
    breakType: z.enum(['unpaid', 'paid']).optional(),
    reviewFlags: z
      .array(z.enum(['end-before-start', 'missing-end-time', 'outside-session']))
      .optional(),
    resolvedAt: isoDateTimeString.optional(),
  })
  .strict()

const breakSnapshotSchema = z
  .object({
    id: z.string().min(1).max(128),
    startTime: isoDateTimeString,
    endTime: isoDateTimeString.optional(),
    status: z.enum(['open', 'closed']),
  })
  .strict()

const correctionValuesSchema = z
  .object({
    workDate: isoDateString.optional(),
    timeIn: isoDateTimeString.optional(),
    timeOut: isoDateTimeString.optional(),
    breakMinutes: z.number().min(0).max(1440).optional(),
    status: z.enum(['in-progress', 'completed']).optional(),
    breakDeductionMode: z.enum(['tracked', 'configured']).optional(),
    reviewFlags: z
      .array(z.enum(['wall-clock-discontinuity', 'time-out-before-time-in', 'invalid-timestamp']))
      .optional(),
    breaks: z.array(breakSnapshotSchema).optional(),
    grossMilliseconds: z.number().min(0).optional(),
    unpaidBreakMilliseconds: z.number().min(0).optional(),
    creditedMilliseconds: z.number().min(0).optional(),
  })
  .strict()

const attendanceCorrectionBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    attendanceSessionId: z.string().min(1).max(128),
    previousValues: correctionValuesSchema,
    updatedValues: correctionValuesSchema,
    reason: z.string().min(1).max(1000),
    correctedAt: isoDateTimeString,
    actorLabel: z.string().max(200).optional(),
    clientRequestId: z.string().max(128).optional(),
    correctionSource: z
      .enum(['manual-correction', 'session-recovery', 'manual-edit', 'deletion-tombstone'])
      .optional(),
    action: z.enum(['edit', 'delete']).optional(),
  })
  .strict()

const activityLogBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    activityDate: isoDateString,
    title: z.string().min(1).max(200),
    description: z.string().max(10_000),
    notes: z.string().max(10_000),
    category: z.string().max(80).optional(),
    attendanceSessionId: z.string().min(1).max(128).optional(),
    createdAt: isoDateTimeString,
    updatedAt: isoDateTimeString,
  })
  .strict()

const appSettingsBackupSchema = z
  .object({
    id: z.literal('app'),
    onboardingCompleted: z.boolean(),
    preferredDateFormat: z.string().min(1).max(40),
    preferredTimeFormat: z.enum(['12-hour', '24-hour']),
    themePreference: z.enum(['light', 'dark', 'system']).optional(),
    appLockEnabled: z.boolean().optional(),
    appLockMode: z.enum(['on-launch', 'inactivity-5m', 'inactivity-15m', 'on-background']).optional(),
    pinHashBase64: z.string().max(256).optional(),
    pinSaltBase64: z.string().max(256).optional(),
    hideSensitiveProfile: z.boolean().optional(),
  })
  .strict()

const journalDraftBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    targetLogId: z.string().min(1).max(128).optional(),
    activityDate: isoDateString,
    title: z.string().max(200),
    description: z.string().max(10_000),
    notes: z.string().max(10_000),
    category: z.string().max(80).optional(),
    attendanceSessionId: z.string().min(1).max(128).optional(),
    baseUpdatedAt: isoDateTimeString.optional(),
    savedAt: isoDateTimeString,
  })
  .strict()

const journalCategoryBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    name: z.string().min(1).max(80),
    archived: z.boolean(),
    createdAt: isoDateTimeString,
    updatedAt: isoDateTimeString,
  })
  .strict()

const journalTemplateBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    name: z.string().min(1).max(100),
    defaultTitle: z.string().max(200),
    defaultDescription: z.string().max(10_000),
    defaultNotes: z.string().max(10_000),
    defaultCategory: z.string().max(80).optional(),
    createdAt: isoDateTimeString,
    updatedAt: isoDateTimeString,
  })
  .strict()

const scheduleExceptionBackupSchema = z
  .object({
    id: z.string().min(1).max(128),
    profileId: z.string().min(1).max(128),
    exceptionDate: isoDateString,
    exceptionType: z.enum([
      'nonworking-day',
      'holiday',
      'planned-leave',
      'custom-workday',
      'adjusted-schedule',
    ]),
    expectedWorkMinutes: z.number().int().min(0).max(1440).optional(),
    customWorkStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    customWorkEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    notes: z.string().max(500).optional(),
    createdAt: isoDateTimeString,
    updatedAt: isoDateTimeString,
  })
  .strict()

export const timeInamoBackupSchema = z
  .object({
    metadata: z
      .object({
        app: z.literal(BACKUP_APP_ID),
        formatVersion: z.literal(BACKUP_FORMAT_VERSION),
        schemaVersion: z.number().int().min(1).max(20),
        appVersion: z.string().max(40).optional(),
        createdAt: isoDateTimeString,
        recordCounts: z
          .object({
            profiles: z.number().int().min(0),
            workSettings: z.number().int().min(0),
            attendanceSessions: z.number().int().min(0),
            breakEvents: z.number().int().min(0),
            attendanceCorrections: z.number().int().min(0),
            activityLogs: z.number().int().min(0),
            appSettings: z.number().int().min(0),
            journalDrafts: z.number().int().min(0),
            scheduleExceptions: z.number().int().min(0).optional(),
            journalCategories: z.number().int().min(0).optional(),
            journalTemplates: z.number().int().min(0).optional(),
          })
          .strict(),
      })
      .strict(),
    data: z
      .object({
        profiles: z.array(profileBackupSchema),
        workSettings: z.array(workSettingsBackupSchema),
        attendanceSessions: z.array(attendanceSessionBackupSchema),
        breakEvents: z.array(breakEventBackupSchema),
        attendanceCorrections: z.array(attendanceCorrectionBackupSchema),
        activityLogs: z.array(activityLogBackupSchema),
        appSettings: z.array(appSettingsBackupSchema),
        journalDrafts: z.array(journalDraftBackupSchema).default([]),
        scheduleExceptions: z.array(scheduleExceptionBackupSchema).default([]),
        journalCategories: z.array(journalCategoryBackupSchema).default([]),
        journalTemplates: z.array(journalTemplateBackupSchema).default([]),
      })
      .strict(),
  })
  .strict()

export type TimeInamoBackupPayload = z.output<typeof timeInamoBackupSchema>

function hasForbiddenKeys(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  if (Array.isArray(value)) return value.some(hasForbiddenKeys)
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true
    if (hasForbiddenKeys((value as Record<string, unknown>)[key])) return true
  }
  return false
}

function hasDuplicateIds(rows: Array<{ id: string }>): boolean {
  const seen = new Set<string>()
  for (const row of rows) {
    if (seen.has(row.id)) return true
    seen.add(row.id)
  }
  return false
}

export interface BackupValidationOutcome {
  valid: true
  payload: TimeInamoBackupPayload
  warnings: string[]
}

export interface BackupValidationFailure {
  valid: false
  error: string
}

export function validateBackupJsonObject(
  raw: unknown,
): BackupValidationOutcome | BackupValidationFailure {
  if (hasForbiddenKeys(raw)) {
    return { valid: false, error: 'Backup file contains unsafe object keys and was rejected.' }
  }

  const parsed = timeInamoBackupSchema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path?.length ? ` (${issue.path.join('.')})` : ''
    return {
      valid: false,
      error: `Invalid or unsupported TimeInamo backup file${path}: ${issue?.message ?? 'malformed structure'}.`,
    }
  }

  const { data } = parsed.data
  const tables: Array<[string, Array<{ id: string }>]> = [
    ['profiles', data.profiles],
    ['workSettings', data.workSettings],
    ['attendanceSessions', data.attendanceSessions],
    ['breakEvents', data.breakEvents],
    ['attendanceCorrections', data.attendanceCorrections],
    ['activityLogs', data.activityLogs],
    ['appSettings', data.appSettings],
    ['journalDrafts', data.journalDrafts],
    ['scheduleExceptions', data.scheduleExceptions],
    ['journalCategories', data.journalCategories],
    ['journalTemplates', data.journalTemplates],
  ]

  for (const [tableName, rows] of tables) {
    if (hasDuplicateIds(rows)) {
      return {
        valid: false,
        error: `Backup integrity check failed: duplicate record IDs found in ${tableName}.`,
      }
    }
  }

  // Enforce at most one active in-progress session per profile.
  const activeByProfile = new Map<string, number>()
  for (const session of data.attendanceSessions) {
    if (session.status === 'in-progress') {
      const count = (activeByProfile.get(session.profileId) ?? 0) + 1
      if (count > 1) {
        return {
          valid: false,
          error:
            'Backup integrity check failed: multiple active in-progress sessions exist for the same profile.',
        }
      }
      activeByProfile.set(session.profileId, count)
    }
  }

  const warnings: string[] = []
  if (data.attendanceSessions.some((s) => s.status === 'in-progress')) {
    warnings.push(
      'This backup contains an active in-progress session. After restore, you can continue or review it on the Attendance page.',
    )
  }

  return { valid: true, payload: parsed.data, warnings }
}
