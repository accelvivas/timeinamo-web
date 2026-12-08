import { Moon, Sun } from 'lucide-react'
import { useTheme } from '../app/themeContext'
import { Brand } from './Brand'

export function PageHeader({ title }: { title: string }) {
  const { resolvedTheme, setThemePreference } = useTheme()
  const isDark = resolvedTheme === 'dark'
  const nextTheme = isDark ? 'light' : 'dark'
  const actionLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode'

  return (
    <header className="page-header">
      <div className="page-header__mobile-brand"><Brand compact /></div>
      <div>
        <p className="page-header__context">TimeInamo workspace</p>
        <p className="page-header__title">{title}</p>
      </div>
      <div className="page-header__actions">
        <span className="page-header__local">Stored locally</span>
        <button
          type="button"
          className="icon-button page-header__theme-toggle"
          onClick={() => void setThemePreference(nextTheme)}
          aria-label={actionLabel}
          title={actionLabel}
        >
          {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
        </button>
      </div>
    </header>
  )
}
