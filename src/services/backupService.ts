import Dexie from 'dexie'
import { database } from '../database/database'
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  MAX_BACKUP_FILE_BYTES,
  validateBackupJsonObject,
  type TimeInamoBackupPayload,
} from '../utils/backupSchema'

export class BackupOperationError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message)
    this.name = 'BackupOperationError'
  }
}

export interface BackupPreview {
  payload: TimeInamoBackupPayload
  filename: string
  profileName: string
  createdAt: string
  manualSessionCount: number
  warnings: string[]
  hasCurrentActiveSession: boolean
}

export interface PersistentStorageStatus {
  supported: boolean
  persisted: boolean
}

export function buildBackupFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const yyyy = date.getFullYear()
  const mm = pad(date.getMonth() + 1)
  const dd = pad(date.getDate())
  const hh = pad(date.getHours())
  const min = pad(date.getMinutes())
  return `TimeInamo_Backup_${yyyy}-${mm}-${dd}_${hh}-${min}.json`
}

export async function getPersistentStorageStatus(): Promise<PersistentStorageStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return { supported: false, persisted: false }
  }
  try {
    const persisted = await navigator.storage.persisted()
    return { supported: true, persisted }
  } catch {
    return { supported: false, persisted: false }
  }
}

export async function requestPersistentStorage(): Promise<PersistentStorageStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false }
  }
  try {
    const persisted = await navigator.storage.persist()
    return { supported: true, persisted }
  } catch {
    return { supported: true, persisted: false }
  }
}

/**
 * Exports all persistent local user data in a single read-only transaction.
 * Never alters existing database rows.
 */
export async function exportCompleteBackup(): Promise<{
  payload: TimeInamoBackupPayload
  filename: string
  json: string
}> {
  const now = new Date()
  const data = await database.transaction(
    'r',
    [
      database.profiles,
      database.workSettings,
      database.attendanceSessions,
      database.breakEvents,
      database.attendanceCorrections,
      database.activityLogs,
      database.appSettings,
      database.journalDrafts,
      database.scheduleExceptions,
      database.journalCategories,
      database.journalTemplates,
    ],
    async () => {
      const [
        profiles,
        workSettings,
        attendanceSessions,
        breakEvents,
        attendanceCorrections,
        activityLogs,
        appSettingsRaw,
        journalDrafts,
        scheduleExceptions,
        journalCategories,
        journalTemplates,
      ] = await Promise.all([
        database.profiles.toArray(),
        database.workSettings.toArray(),
        database.attendanceSessions.toArray(),
        database.breakEvents.toArray(),
        database.attendanceCorrections.toArray(),
        database.activityLogs.toArray(),
        database.appSettings.toArray(),
        database.journalDrafts.toArray(),
        database.scheduleExceptions.toArray(),
        database.journalCategories.toArray(),
        database.journalTemplates.toArray(),
      ])

      // Never export local PIN hash/salt into portable backup JSON files.
      const appSettings = appSettingsRaw.map((entry) => ({
        id: entry.id,
        onboardingCompleted: entry.onboardingCompleted,
        preferredDateFormat: entry.preferredDateFormat,
        preferredTimeFormat: entry.preferredTimeFormat,
        ...(entry.themePreference !== undefined ? { themePreference: entry.themePreference } : {}),
        ...(entry.hideSensitiveProfile !== undefined
          ? { hideSensitiveProfile: entry.hideSensitiveProfile }
          : {}),
      }))

      return {
        profiles,
        workSettings,
        attendanceSessions,
        breakEvents,
        attendanceCorrections,
        activityLogs,
        appSettings,
        journalDrafts,
        scheduleExceptions,
        journalCategories,
        journalTemplates,
      }
    },
  )

  const payload: TimeInamoBackupPayload = {
    metadata: {
      app: BACKUP_APP_ID,
      formatVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: database.verno,
      appVersion: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0',
      createdAt: now.toISOString(),
      recordCounts: {
        profiles: data.profiles.length,
        workSettings: data.workSettings.length,
        attendanceSessions: data.attendanceSessions.length,
        breakEvents: data.breakEvents.length,
        attendanceCorrections: data.attendanceCorrections.length,
        activityLogs: data.activityLogs.length,
        appSettings: data.appSettings.length,
        journalDrafts: data.journalDrafts.length,
        scheduleExceptions: data.scheduleExceptions.length,
        journalCategories: data.journalCategories.length,
        journalTemplates: data.journalTemplates.length,
      },
    },
    data,
  }

  return {
    payload,
    filename: buildBackupFilename(now),
    json: JSON.stringify(payload, null, 2),
  }
}

export async function parseAndValidateBackupFile(file: File): Promise<BackupPreview> {
  if (file.size <= 0) {
    throw new BackupOperationError('The selected backup file is empty.')
  }
  if (file.size > MAX_BACKUP_FILE_BYTES) {
    throw new BackupOperationError('Backup files must be 10 MB or smaller.')
  }

  let rawText: string
  try {
    rawText = await file.text()
  } catch (error) {
    throw new BackupOperationError('Could not read the selected backup file.', error)
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch (error) {
    throw new BackupOperationError('The selected file is not valid JSON.', error)
  }

  const validation = validateBackupJsonObject(parsedJson)
  if (!validation.valid) {
    throw new BackupOperationError(validation.error)
  }

  const activeCurrent = await database.attendanceSessions
    .where('status')
    .equals('in-progress')
    .count()

  const warnings = [...validation.warnings]
  if (activeCurrent > 0) {
    warnings.push(
      'You currently have an active work session in this browser. Replacing your local data will overwrite that active session unless you cancel and Time Out first.',
    )
  }

  const profileName = validation.payload.data.profiles[0]?.fullName ?? 'Unnamed profile'
  const manualSessionCount = validation.payload.data.attendanceSessions.filter(
    (s) => (s.entryMethod ?? s.source) === 'manual',
  ).length

  return {
    payload: validation.payload,
    filename: file.name,
    profileName,
    createdAt: validation.payload.metadata.createdAt,
    manualSessionCount,
    warnings,
    hasCurrentActiveSession: activeCurrent > 0,
  }
}

/**
 * Performs an atomic replacement restore across all 8 Dexie tables.
 * Validation MUST succeed before this function is called; if any write fails,
 * IndexedDB rolls back the entire transaction so existing data is preserved.
 */
export async function restoreBackupAtomically(payload: TimeInamoBackupPayload): Promise<void> {
  const recheck = validateBackupJsonObject(payload)
  if (!recheck.valid) {
    throw new BackupOperationError(recheck.error)
  }

  const { data } = recheck.payload

  try {
    await database.transaction(
      'rw',
      [
        database.profiles,
        database.workSettings,
        database.attendanceSessions,
        database.breakEvents,
        database.attendanceCorrections,
        database.activityLogs,
        database.appSettings,
        database.journalDrafts,
        database.scheduleExceptions,
        database.journalCategories,
        database.journalTemplates,
      ],
      async () => {
        await Promise.all([
          database.profiles.clear(),
          database.workSettings.clear(),
          database.attendanceSessions.clear(),
          database.breakEvents.clear(),
          database.attendanceCorrections.clear(),
          database.activityLogs.clear(),
          database.appSettings.clear(),
          database.journalDrafts.clear(),
          database.scheduleExceptions.clear(),
          database.journalCategories.clear(),
          database.journalTemplates.clear(),
        ])

        if (data.profiles.length) await database.profiles.bulkPut(data.profiles)
        if (data.workSettings.length) await database.workSettings.bulkPut(data.workSettings)
        if (data.attendanceSessions.length) {
          await database.attendanceSessions.bulkPut(data.attendanceSessions)
        }
        if (data.breakEvents.length) await database.breakEvents.bulkPut(data.breakEvents)
        if (data.attendanceCorrections.length) {
          await database.attendanceCorrections.bulkPut(data.attendanceCorrections)
        }
        if (data.activityLogs.length) await database.activityLogs.bulkPut(data.activityLogs)
        if (data.appSettings.length) await database.appSettings.bulkPut(data.appSettings)
        if (data.journalDrafts.length) await database.journalDrafts.bulkPut(data.journalDrafts)
        if (data.scheduleExceptions.length) {
          await database.scheduleExceptions.bulkPut(data.scheduleExceptions)
        }
        if (data.journalCategories.length) {
          await database.journalCategories.bulkPut(data.journalCategories)
        }
        if (data.journalTemplates.length) {
          await database.journalTemplates.bulkPut(data.journalTemplates)
        }
      },
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === 'QuotaExceededError') {
      throw new BackupOperationError(
        'This browser does not have enough storage space to restore this backup. Your existing records were preserved.',
        error,
      )
    }
    if (error instanceof Dexie.DatabaseClosedError || error instanceof Dexie.OpenFailedError) {
      throw new BackupOperationError(
        'Local storage is unavailable. Your existing records were not modified.',
        error,
      )
    }
    throw new BackupOperationError(
      'Restore failed and was rolled back. Your existing local records remain unchanged.',
      error,
    )
  }
}
