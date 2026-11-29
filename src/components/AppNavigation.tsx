import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { navigationItems } from '../utils/navigation'
import { Brand } from './Brand'

interface AppNavigationProps {
  collapsed: boolean
  onToggle: () => void
}

export function AppNavigation({ collapsed, onToggle }: AppNavigationProps) {
  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="sidebar__brand"><Brand compact={collapsed} /></div>
        <nav className="sidebar__nav">
          {navigationItems.map(({ label, path, icon: Icon }) => (
            <NavLink
              key={path}
              className={({ isActive }) => isActive ? 'nav-link nav-link--active' : 'nav-link'}
              to={path}
              end={path === '/'}
              title={collapsed ? label : undefined}
            >
              <Icon aria-hidden="true" />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>
        <button
          className="sidebar-toggle"
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
          {!collapsed && <span>Collapse sidebar</span>}
        </button>
      </aside>

      <nav className="mobile-nav" aria-label="Primary navigation">
        {navigationItems.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            className={({ isActive }) => isActive ? 'mobile-nav__link mobile-nav__link--active' : 'mobile-nav__link'}
            to={path}
            end={path === '/'}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  )
}
