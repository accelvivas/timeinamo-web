import { database } from '../database/database'
import type { AppLockMode, AppSettings } from '../types/domain'
import { hashPin, validatePinFormat, verifyPin } from '../utils/appLockCrypto'

async function requireAppSettings(): Promise<AppSettings> {
  const existing = await database.appSettings.get('app')
  if (!existing) {
    throw new Error('Local app settings are not initialized yet.')
  }
  return existing
}

export async function enableAppLock(pin: string, mode: AppLockMode = 'on-launch'): Promise<void> {
  const validation = validatePinFormat(pin)
  if (!validation.valid) {
    throw new Error(validation.error)
  }
  const { hashBase64, saltBase64 } = await hashPin(pin)
  const settings = await requireAppSettings()
  await database.appSettings.put({
    ...settings,
    appLockEnabled: true,
    appLockMode: mode,
    pinHashBase64: hashBase64,
    pinSaltBase64: saltBase64,
  })
}

export async function verifyAppLockPin(pin: string): Promise<boolean> {
  const settings = await database.appSettings.get('app')
  if (!settings?.appLockEnabled || !settings.pinHashBase64 || !settings.pinSaltBase64) {
    return true
  }
  return verifyPin(pin, settings.pinHashBase64, settings.pinSaltBase64)
}

export async function changeAppLockPin(currentPin: string, newPin: string): Promise<void> {
  const settings = await requireAppSettings()
  if (!settings.appLockEnabled || !settings.pinHashBase64 || !settings.pinSaltBase64) {
    throw new Error('App lock is not currently enabled.')
  }
  const matches = await verifyPin(currentPin, settings.pinHashBase64, settings.pinSaltBase64)
  if (!matches) {
    throw new Error('Current PIN is incorrect.')
  }
  const validation = validatePinFormat(newPin)
  if (!validation.valid) {
    throw new Error(validation.error)
  }
  const { hashBase64, saltBase64 } = await hashPin(newPin)
  await database.appSettings.put({
    ...settings,
    pinHashBase64: hashBase64,
    pinSaltBase64: saltBase64,
  })
}

export async function disableAppLock(currentPin: string): Promise<void> {
  const settings = await requireAppSettings()
  if (!settings.appLockEnabled) return
  if (settings.pinHashBase64 && settings.pinSaltBase64) {
    const matches = await verifyPin(currentPin, settings.pinHashBase64, settings.pinSaltBase64)
    if (!matches) {
      throw new Error('Current PIN is incorrect.')
    }
  }
  await database.appSettings.put({
    ...settings,
    appLockEnabled: false,
    pinHashBase64: undefined,
    pinSaltBase64: undefined,
  })
}

export async function updateAppLockPreferences(updates: {
  appLockMode?: AppLockMode
  hideSensitiveProfile?: boolean
}): Promise<void> {
  const settings = await requireAppSettings()
  await database.appSettings.put({
    ...settings,
    ...(updates.appLockMode !== undefined ? { appLockMode: updates.appLockMode } : {}),
    ...(updates.hideSensitiveProfile !== undefined
      ? { hideSensitiveProfile: updates.hideSensitiveProfile }
      : {}),
  })
}

export function triggerManualAppLock(): void {
  window.dispatchEvent(new CustomEvent('timeinamo:lock-now'))
}
