import type { ResolvedTheme, ThemePreference } from '../types/domain'

export const THEME_BOOT_STORAGE_KEY = 'timeinamo:theme'
export const LIGHT_THEME_COLOR = '#0F766E'
export const DARK_THEME_COLOR = '#0B1413'

export function normalizeThemePreference(value: unknown): ThemePreference {
  if (value === 'light' || value === 'dark' || value === 'system') {
    return value
  }
  return 'system'
}

export function getSystemResolvedTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light'
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme = getSystemResolvedTheme(),
): ResolvedTheme {
  return preference === 'system' ? systemTheme : preference
}

export function readBootThemePreference(): ThemePreference {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'system'
    return normalizeThemePreference(window.localStorage.getItem(THEME_BOOT_STORAGE_KEY))
  } catch {
    return 'system'
  }
}

export function writeBootThemePreference(preference: ThemePreference): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_BOOT_STORAGE_KEY, preference)
    }
  } catch {
    // Ignore storage quota or private-mode restrictions for the boot hint.
  }
}

export function applyThemeToDocument(
  preference: ThemePreference,
  resolved: ResolvedTheme,
): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = resolved
  root.dataset.themePreference = preference
  root.style.colorScheme = resolved

  const themeColor = resolved === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  meta.content = themeColor
}
