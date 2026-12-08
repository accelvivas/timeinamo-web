import type { OnboardingFormInput } from '../validation/onboarding'

const ONBOARDING_DRAFT_KEY = 'timeinamo:onboarding-draft:v1'

export function readOnboardingDraft(): Partial<OnboardingFormInput> | null {
  try {
    const raw = window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as Partial<OnboardingFormInput>
  } catch {
    return null
  }
}

export function writeOnboardingDraft(patch: Partial<OnboardingFormInput>): void {
  try {
    const existing = readOnboardingDraft() ?? {}
    const merged = { ...existing, ...patch }
    window.sessionStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(merged))
  } catch {
    // Ignore storage quota or private-mode sessionStorage restrictions;
    // Dexie persistence on Complete Setup remains the source of truth.
  }
}

export function clearOnboardingDraft(): void {
  try {
    window.sessionStorage.removeItem(ONBOARDING_DRAFT_KEY)
  } catch {
    // Ignore storage errors on cleanup.
  }
}
