import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../../app/themeContext'
import type { ThemePreference } from '../../types/domain'

const THEME_OPTIONS: Array<{
  value: ThemePreference
  label: string
  icon: typeof Sun
}> = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System Default', icon: Monitor },
]

export function AppearanceSection() {
  const { preference, resolvedTheme, setThemePreference } = useTheme()

  const activeSummary =
    preference === 'system'
      ? `Following system preference (currently ${resolvedTheme === 'dark' ? 'Dark' : 'Light'}).`
      : `Always using ${preference === 'dark' ? 'Dark' : 'Light'} mode on this browser.`

  return (
    <section className="foundation-panel" aria-labelledby="settings-appearance-title">
      <div className="foundation-panel__heading">
        <div>
          <h2 id="settings-appearance-title">Appearance</h2>
          <p>Choose how TimeInamo looks on your device.</p>
        </div>
        <span className="history-badge history-badge--neutral">
          {resolvedTheme === 'dark' ? 'Dark active' : 'Light active'}
        </span>
      </div>

      <div className="appearance-body">
        <div
          className="appearance-segmented"
          role="radiogroup"
          aria-labelledby="settings-appearance-title"
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon
            const selected = preference === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`appearance-option ${selected ? 'appearance-option--active' : ''}`}
                onClick={() => void setThemePreference(option.value)}
              >
                <Icon aria-hidden="true" />
                <span>{option.label}</span>
              </button>
            )
          })}
        </div>

        <p className="appearance-meta" role="status" aria-live="polite">
          {activeSummary} Changing appearance updates immediately without resetting forms,
          active work timers, or printed report layouts.
        </p>
      </div>
    </section>
  )
}
