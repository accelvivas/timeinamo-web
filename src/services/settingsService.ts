import Dexie from 'dexie'
import { database } from '../database/database'
import type { AppSettings, Profile, WorkSettings } from '../types/domain'
import { isValidAvatarDataUrl } from '../utils/profileAvatar'
import {
  resolveDefaultBreakMinutes,
  settingsSchema,
  type SettingsFormInput,
} from '../validation/settings'

const LOCAL_PROFILE_ID = 'local-profile'
const LOCAL_WORK_SETTINGS_ID = 'local-work-settings'

export type SettingsSaveErrorKind = 'validation' | 'quota' | 'storage' | 'unknown'

export class SettingsSaveError extends Error {
  constructor(
    public readonly kind: SettingsSaveErrorKind,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message)
    this.name = 'SettingsSaveError'
  }
}

export interface SettingsSnapshot {
  profile: Profile
  workSettings: WorkSettings
  appSettings: AppSettings
  hasActiveSession: boolean
}

const inFlightSettingsSaves = new Map<string, Promise<SettingsSnapshot>>()

function classifyStorageError(error: unknown): { kind: SettingsSaveErrorKind; message: string } {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return {
      kind: 'quota',
      message: 'This browser does not have enough storage available to save your settings.',
    }
  }
  if (error instanceof Dexie.DatabaseClosedError || error instanceof Dexie.OpenFailedError) {
    return {
      kind: 'storage',
      message:
        'Local browser storage is unavailable. Check private-browsing or site-storage settings.',
    }
  }
  return {
    kind: 'unknown',
    message: 'Settings could not be saved. No partial changes were committed.',
  }
}

export async function getSettingsSnapshot(): Promise<SettingsSnapshot | undefined> {
  const profile = await database.profiles.orderBy('createdAt').first()
  if (!profile) return undefined
  const workSettings = await database.workSettings.where('profileId').equals(profile.id).first()
  if (!workSettings) return undefined

  const existingAppSettings = await database.appSettings.get('app')
  const appSettings: AppSettings = existingAppSettings ?? {
    id: 'app',
    onboardingCompleted: true,
    preferredDateFormat: 'MMM d, yyyy',
    preferredTimeFormat: '12-hour',
  }

  const activeSession = await database.attendanceSessions
    .where('profileId')
    .equals(profile.id)
    .filter((session) => session.status === 'in-progress')
    .first()

  return {
    profile,
    workSettings,
    appSettings,
    hasActiveSession: Boolean(activeSession),
  }
}

async function executeSaveSettings(rawInput: SettingsFormInput): Promise<SettingsSnapshot> {
  const parsed = settingsSchema.safeParse(rawInput)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? 'Please review the highlighted fields.'
    throw new SettingsSaveError('validation', firstIssue, parsed.error)
  }

  const values = parsed.data

  try {
    // Only profiles, workSettings, and appSettings are modified. Historical
    // attendanceSessions, breakEvents, and attendanceCorrections are never
    // rewritten when preferences or default policies change.
    return await database.transaction(
      'rw',
      database.profiles,
      database.workSettings,
      database.appSettings,
      async () => {
        const existingProfile = await database.profiles.orderBy('createdAt').first()
        const profileId = existingProfile?.id ?? LOCAL_PROFILE_ID
        const now = new Date().toISOString()

        const profile: Profile = {
          id: profileId,
          fullName: values.fullName,
          ...(values.companyName ? { companyName: values.companyName } : {}),
          ...(values.department ? { department: values.department } : {}),
          ...(values.avatarDataUrl ? { avatarDataUrl: values.avatarDataUrl } : {}),
          createdAt: existingProfile?.createdAt ?? now,
          updatedAt: now,
        }

        const existingWorkSettings = await database.workSettings
          .where('profileId')
          .equals(profileId)
          .first()

        const workSettings: WorkSettings = {
          id: existingWorkSettings?.id ?? LOCAL_WORK_SETTINGS_ID,
          profileId,
          requiredHours: values.requiredHours,
          ...(values.internshipStartDate
            ? { internshipStartDate: values.internshipStartDate }
            : {}),
          workStart: values.workStart,
          workEnd: values.workEnd,
          workingDays: values.workingDays,
          defaultBreakMinutes: resolveDefaultBreakMinutes(values),
          breakPolicy: values.breakPolicy,
          timezone: values.timezone,
          weeklyGoalEnabled: values.weeklyGoalEnabled,
          weeklyGoalHours: values.weeklyGoalEnabled ? values.weeklyGoalHours : 0,
        }

        const existingAppSettings = await database.appSettings.get('app')
        const appSettings: AppSettings = {
          ...(existingAppSettings ?? {
            id: 'app',
            onboardingCompleted: true,
          }),
          id: 'app',
          preferredDateFormat: values.preferredDateFormat,
          preferredTimeFormat: values.preferredTimeFormat,
        }

        await database.profiles.put(profile)
        await database.workSettings.put(workSettings)
        await database.appSettings.put(appSettings)

        return {
          profile,
          workSettings,
          appSettings,
          hasActiveSession: false,
        }
      },
    )
  } catch (error) {
    if (error instanceof SettingsSaveError) throw error
    const classified = classifyStorageError(error)
    throw new SettingsSaveError(classified.kind, classified.message, error)
  }
}

export async function saveSettings(
  rawInput: SettingsFormInput,
  clientRequestId?: string,
): Promise<SettingsSnapshot> {
  if (clientRequestId) {
    const existing = inFlightSettingsSaves.get(clientRequestId)
    if (existing) return existing
  }

  const promise = executeSaveSettings(rawInput)
  if (clientRequestId) {
    inFlightSettingsSaves.set(clientRequestId, promise)
    promise.finally(() => {
      inFlightSettingsSaves.delete(clientRequestId)
    })
  }
  return promise
}

let inFlightAvatarUpdate: Promise<Profile> | null = null

/**
 * Atomically updates or removes only the local profile picture without modifying
 * name, organization, attendance sessions, or journal records.
 */
export async function updateProfileAvatar(
  avatarDataUrl: string | undefined,
): Promise<Profile> {
  if (!isValidAvatarDataUrl(avatarDataUrl)) {
    throw new SettingsSaveError(
      'validation',
      'Choose a valid JPG, PNG, or WebP profile picture.',
    )
  }

  const run = async (): Promise<Profile> => {
    try {
      return await database.transaction('rw', database.profiles, async () => {
        const existingProfile = await database.profiles.orderBy('createdAt').first()
        if (!existingProfile) {
          throw new SettingsSaveError(
            'storage',
            'Your local profile could not be found. Complete setup first.',
          )
        }

        const now = new Date().toISOString()
        const updatedProfile: Profile = {
          id: existingProfile.id,
          fullName: existingProfile.fullName,
          ...(existingProfile.companyName ? { companyName: existingProfile.companyName } : {}),
          ...(existingProfile.department ? { department: existingProfile.department } : {}),
          ...(avatarDataUrl ? { avatarDataUrl } : {}),
          createdAt: existingProfile.createdAt,
          updatedAt: now,
        }

        await database.profiles.put(updatedProfile)
        return updatedProfile
      })
    } catch (error) {
      if (error instanceof SettingsSaveError) throw error
      const classified = classifyStorageError(error)
      throw new SettingsSaveError(classified.kind, classified.message, error)
    }
  }

  const next = inFlightAvatarUpdate ? inFlightAvatarUpdate.then(run, run) : run()
  inFlightAvatarUpdate = next
  try {
    return await next
  } finally {
    if (inFlightAvatarUpdate === next) {
      inFlightAvatarUpdate = null
    }
  }
}
