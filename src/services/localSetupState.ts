import { database } from '../database/database'
import type { Profile, WorkSettings } from '../types/domain'
import { onboardingSchema, type OnboardingFormInput } from '../validation/onboarding'

export type LocalSetupStatus = 'complete' | 'needs-setup' | 'malformed'

export interface LocalSetupSnapshot {
  status: LocalSetupStatus
  defaults: OnboardingFormInput
}

const baseDefaults: OnboardingFormInput = {
  fullName: '',
  companyName: '',
  department: '',
  requiredHours: 400,
  internshipStartDate: '',
  workingDays: ['1', '2', '3', '4', '5'],
  workStart: '08:00',
  workEnd: '17:00',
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
    requiredHours: Number.isFinite(settings?.requiredHours) ? settings!.requiredHours : 400,
    internshipStartDate: typeof settings?.internshipStartDate === 'string' ? settings.internshipStartDate : '',
    workingDays: Array.isArray(settings?.workingDays)
      ? settings.workingDays.map(String) as OnboardingFormInput['workingDays']
      : ['1', '2', '3', '4', '5'],
    workStart: typeof settings?.workStart === 'string' ? settings.workStart : '08:00',
    workEnd: typeof settings?.workEnd === 'string' ? settings.workEnd : '17:00',
    breakPolicy,
    customBreakMinutes: breakPolicy === 'custom' && Number.isFinite(settings?.defaultBreakMinutes)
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
  if (Number.isNaN(Date.parse(profile.createdAt)) || Number.isNaN(Date.parse(profile.updatedAt))) return false
  return true
}

export async function loadLocalSetupState(): Promise<LocalSetupSnapshot> {
  return database.transaction('r', database.profiles, database.workSettings, database.appSettings, async () => {
    const appSettings = await database.appSettings.get('app')
    const profiles = await database.profiles.orderBy('createdAt').toArray()
    const profile = profiles[0]
    const workSettings = profile
      ? await database.workSettings.where('profileId').equals(profile.id).first()
      : undefined
    const defaults = defaultsFromStored(profile, workSettings)

    if (!appSettings?.onboardingCompleted) {
      return { status: 'needs-setup', defaults }
    }

    return hasValidStoredShape(profile, workSettings) && onboardingSchema.safeParse(defaults).success
      ? { status: 'complete', defaults }
      : { status: 'malformed', defaults }
  })
}

export function getFreshSetupDefaults(): OnboardingFormInput {
  return { ...baseDefaults, workingDays: [...baseDefaults.workingDays] }
}
