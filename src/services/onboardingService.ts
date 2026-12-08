import Dexie from 'dexie'
import { database } from '../database/database'
import type { AppSettings, Profile, WorkSettings } from '../types/domain'
import { getBreakMinutes, type OnboardingValues } from '../validation/onboarding'
import { clearOnboardingDraft } from './onboardingDraftStorage'

const LOCAL_PROFILE_ID = 'local-profile'
const LOCAL_WORK_SETTINGS_ID = 'local-work-settings'

export type SetupSaveErrorKind = 'quota' | 'storage' | 'unknown'

export class SetupSaveError extends Error {
  constructor(public readonly kind: SetupSaveErrorKind, cause: unknown) {
    super(
      kind === 'quota'
        ? 'This browser does not have enough storage available to save setup.'
        : kind === 'storage'
          ? 'Local browser storage is unavailable. Check private-browsing or site-storage settings.'
          : 'Setup could not be saved. No partial profile was committed.',
      { cause },
    )
  }
}

let inFlightOnboardingSave: Promise<{ profile: Profile }> | null = null

function classifyStorageError(error: unknown): SetupSaveErrorKind {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') return 'quota'
  if (error instanceof Dexie.DatabaseClosedError || error instanceof Dexie.OpenFailedError) {
    return 'storage'
  }
  return 'unknown'
}

export async function saveOnboarding(
  values: OnboardingValues,
  options: { repair?: boolean } = {},
): Promise<{ profile: Profile }> {
  if (inFlightOnboardingSave) {
    return inFlightOnboardingSave
  }

  const run = (async () => {
    try {
      const result = await database.transaction(
        'rw',
        database.profiles,
        database.workSettings,
        database.appSettings,
        async () => {
          const completed = await database.appSettings.get('app')
          const existingProfile = await database.profiles.orderBy('createdAt').first()
          if (completed?.onboardingCompleted && existingProfile && !options.repair) {
            return { profile: existingProfile }
          }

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
            workingDays: [...values.workingDays].sort((a, b) => a - b),
            defaultBreakMinutes: getBreakMinutes(values),
            breakPolicy: values.breakPolicy,
            timezone: values.timezone,
          }

          const appSettings: AppSettings = {
            id: 'app',
            onboardingCompleted: true,
            preferredDateFormat: completed?.preferredDateFormat ?? 'MMM d, yyyy',
            preferredTimeFormat: completed?.preferredTimeFormat ?? '12-hour',
          }

          await database.profiles.put(profile)
          await database.workSettings.put(workSettings)
          await database.appSettings.put(appSettings)
          return { profile }
        },
      )

      clearOnboardingDraft()
      return result
    } catch (error) {
      throw new SetupSaveError(classifyStorageError(error), error)
    }
  })()

  inFlightOnboardingSave = run
  run.finally(() => {
    inFlightOnboardingSave = null
  })
  return run
}
