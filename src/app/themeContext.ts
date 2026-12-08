import { createContext, useContext } from 'react'
import type { ResolvedTheme, ThemePreference } from '../types/domain'

export interface ThemeContextValue {
  preference: ThemePreference
  resolvedTheme: ResolvedTheme
  setThemePreference: (next: ThemePreference) => Promise<void>
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider.')
  }
  return ctx
}
