import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { database } from '../database/database'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import type { ResolvedTheme, ThemePreference } from '../types/domain'
import {
  applyThemeToDocument,
  getSystemResolvedTheme,
  normalizeThemePreference,
  readBootThemePreference,
  resolveTheme,
  writeBootThemePreference,
} from '../utils/theme'
import { ThemeContext, type ThemeContextValue } from './themeContext'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [bootPreference] = useState<ThemePreference>(readBootThemePreference)
  const [localOverride, setLocalOverride] = useState<ThemePreference | null>(null)
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemResolvedTheme)

  const appSettingsQuery = useDexieLiveQuery(() => database.appSettings.get('app'), [])

  const dbPreference =
    appSettingsQuery.status === 'ready' && appSettingsQuery.value?.themePreference !== undefined
      ? normalizeThemePreference(appSettingsQuery.value.themePreference)
      : null

  const preference: ThemePreference = localOverride ?? dbPreference ?? bootPreference
  const resolvedTheme = resolveTheme(preference, systemTheme)

  // Listen for OS/browser theme changes without modifying the saved preference.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light')
    }
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  // Sync external DOM attributes, meta theme-color, and boot hint.
  useEffect(() => {
    writeBootThemePreference(preference)
    applyThemeToDocument(preference, resolvedTheme)
  }, [preference, resolvedTheme])

  const setThemePreference = useCallback(async (next: ThemePreference) => {
    const normalized = normalizeThemePreference(next)
    const nextResolved = resolveTheme(normalized, getSystemResolvedTheme())
    setLocalOverride(normalized)
    writeBootThemePreference(normalized)
    applyThemeToDocument(normalized, nextResolved)

    try {
      await database.transaction('rw', database.appSettings, async () => {
        const existing = await database.appSettings.get('app')
        if (!existing) return
        await database.appSettings.put({
          ...existing,
          themePreference: normalized,
        })
      })
    } catch (error) {
      console.error('Failed to persist theme preference in IndexedDB.', error)
    }
  }, [])

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, resolvedTheme, setThemePreference }),
    [preference, resolvedTheme, setThemePreference],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}
