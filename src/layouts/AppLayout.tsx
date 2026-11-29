import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AppNavigation } from '../components/AppNavigation'
import { AppErrorBoundary } from '../components/AppErrorBoundary'
import { PageHeader } from '../components/PageHeader'
import { PwaUpdateNotice } from '../components/PwaUpdateNotice'
import { RouteLoadingBoundary } from '../components/RouteLoadingBoundary'
import { getNavigationItem } from '../utils/navigation'

export function AppLayout() {
  const { pathname } = useLocation()
  const activeItem = getNavigationItem(pathname)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('timeinamo:sidebar-collapsed') === 'true'
    } catch {
      return false
    }
  })

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      const next = !current
      try {
        window.localStorage.setItem('timeinamo:sidebar-collapsed', String(next))
      } catch {
        // The shell still works when browser storage is unavailable.
      }
      return next
    })
  }

  return (
    <div className={sidebarCollapsed ? 'app-shell app-shell--collapsed' : 'app-shell'}>
      <AppNavigation collapsed={sidebarCollapsed} onToggle={toggleSidebar} />
      <div className="app-workspace">
        <PageHeader title={activeItem?.label ?? 'Page not found'} />
        <main className="app-main" id="main-content" tabIndex={-1}>
          <AppErrorBoundary key={pathname}>
            <RouteLoadingBoundary>
              <Outlet />
            </RouteLoadingBoundary>
          </AppErrorBoundary>
        </main>
      </div>
      <PwaUpdateNotice />
    </div>
  )
}
