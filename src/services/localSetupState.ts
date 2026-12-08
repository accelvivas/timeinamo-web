import { database } from '../database/database'
import type { Profile, WorkSettings } from '../types/domain'
import { legacyCompletedSetupSchema, type OnboardingFormInput } from '../validation/onboarding'

export type LocalSetupStatus = 'complete' | 'needs-setup' | 'malformed'

export interface LocalSetupSnapshot {
  status: LocalSetupStatus
  defaults: OnboardingFormInput
  firstName?: string
  hasExistingRecords: boolean
}

const baseDefaults: OnboardingFormInput = {
  fullName: '',
  companyName: '',
  department: '',
  avatarDataUrl: undefined,
  requiredHours: 400,
  internshipStartDate: '',
  workingDays: ['1', '2', '3', '4', '5'],
  workStart: '08:00',
  workEnd: '16:00',
  breakPolicy: 'fixed-60',
  customBreakMinutes: 30,
  timezone: 'Asia/Manila',
}

function inferBreakPolicy(minutes: number | undefined): OnboardingFormInput['breakPolicy'] {
  if (minutes === 0) return 'none'
  if (minutes === 30) return 'fixed-30'
  if (minutes === 60 || minutes === undefined) return 'fixed-60'
  return 'custom'
}

function defaultsFromStored(profile?: Profile, settings?: WorkSettings): OnboardingFormInput {
  const breakPolicy = settings?.breakPolicy ?? inferBreakPolicy(settings?.defaultBreakMinutes)
  return {
    fullName: typeof profile?.fullName === 'string' ? profile.fullName : '',
    companyName: typeof profile?.companyName === 'string' ? profile.companyName : '',
    department: typeof profile?.department === 'string' ? profile.department : '',
    avatarDataUrl: typeof profile?.avatarDataUrl === 'string' ? profile.avatarDataUrl : undefined,
    requiredHours: Number.isFinite(settings?.requiredHours) ? settings!.requiredHours : 400,
    internshipStartDate:
      typeof settings?.internshipStartDate === 'string' ? settings.internshipStartDate : '',
    workingDays: Array.isArray(settings?.workingDays)
      ? (settings.workingDays.map(String) as OnboardingFormInput['workingDays'])
      : ['1', '2', '3', '4', '5'],
    workStart: typeof settings?.workStart === 'string' ? settings.workStart : '08:00',
    workEnd: typeof settings?.workEnd === 'string' ? settings.workEnd : '16:00',
    breakPolicy,
    customBreakMinutes:
      breakPolicy === 'custom' && Number.isFinite(settings?.defaultBreakMinutes)
        ? settings!.defaultBreakMinutes
        : 30,
    timezone: typeof settings?.timezone === 'string' ? settings.timezone : 'Asia/Manila',
  }
}

function hasValidStoredShape(profile: Profile | undefined, settings: WorkSettings | undefined) {
  if (!profile || !settings || settings.profileId !== profile.id) return false
  if (typeof profile.id !== 'string' || typeof profile.fullName !== 'string') return false
  if (profile.companyName !== undefined && typeof profile.companyName !== 'string') return false
  if (profile.department !== undefined && typeof profile.department !== 'string') return false
  if (profile.avatarDataUrl !== undefined && typeof profile.avatarDataUrl !== 'string') return false
  if (Number.isNaN(Date.parse(profile.createdAt)) || Number.isNaN(Date.parse(profile.updatedAt))) {
    return false
  }
  return true
}

function extractFirstName(fullName: string | undefined): string | undefined {
  const trimmed = fullName?.trim()
  if (!trimmed) return undefined
  return trimmed.split(/\s+/)[0]
}

export async function loadLocalSetupState(): Promise<LocalSetupSnapshot> {
  return database.transaction(
    'r',
    database.profiles,
    database.workSettings,
    database.appSettings,
    database.attendanceSessions,
    async () => {
      const appSettings = await database.appSettings.get('app')
      const profiles = await database.profiles.orderBy('createdAt').toArray()
      const profile = profiles[0]
      const workSettings = profile
        ? await database.workSettings.where('profileId').equals(profile.id).first()
        : undefined
      const sessionCount = await database.attendanceSessions.count()
      const hasExistingRecords = Boolean(profile || workSettings || sessionCount > 0)
      const defaults = defaultsFromStored(profile, workSettings)
      const firstName = extractFirstName(profile?.fullName)

      if (!appSettings?.onboardingCompleted) {
        return {
          status: hasExistingRecords ? 'malformed' : 'needs-setup',
          defaults,
          firstName,
          hasExistingRecords,
        }
      }

      return hasValidStoredShape(profile, workSettings) &&
        legacyCompletedSetupSchema.safeParse(defaults).success
        ? { status: 'complete', defaults, firstName, hasExistingRecords }
        : { status: 'malformed', defaults, firstName, hasExistingRecords }
    },
  )
}

export function getFreshSetupDefaults(): OnboardingFormInput {
  return { ...baseDefaults, workingDays: [...baseDefaults.workingDays] }
}
