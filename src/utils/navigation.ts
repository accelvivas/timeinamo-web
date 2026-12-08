import type { LucideIcon } from 'lucide-react'
import {
  BookOpenText,
  ChartNoAxesColumnIncreasing,
  Clock3,
  FileText,
  House,
  Settings,
} from 'lucide-react'

export interface NavigationItem {
  label: string
  path: string
  icon: LucideIcon
}

export const navigationItems: NavigationItem[] = [
  { label: 'Home', path: '/', icon: House },
  { label: 'Attendance', path: '/attendance', icon: Clock3 },
  { label: 'Journal', path: '/journal', icon: BookOpenText },
  { label: 'Progress', path: '/progress', icon: ChartNoAxesColumnIncreasing },
  { label: 'Reports', path: '/reports', icon: FileText },
  { label: 'Settings', path: '/settings', icon: Settings },
]

export function getNavigationItem(pathname: string) {
  return navigationItems.find(({ path }) => path === '/' ? pathname === '/' : pathname.startsWith(path))
}
