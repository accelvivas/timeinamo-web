import { createBrowserRouter } from 'react-router-dom'
import { OnboardingGuard } from '../components/OnboardingGuard'
import { AppLayout } from '../layouts/AppLayout'
import { AttendancePage } from '../pages/AttendancePage'
import { DashboardPage } from '../pages/DashboardPage'
import { ModulePlaceholderPage } from '../pages/ModulePlaceholderPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OnboardingPage } from '../pages/OnboardingPage'

export const router = createBrowserRouter([
  {
    path: '/onboarding',
    element: <OnboardingPage />,
  },
  {
    element: <OnboardingGuard />,
    children: [
      {
        path: '/',
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'attendance', element: <AttendancePage /> },
          { path: 'journal', element: <ModulePlaceholderPage module="Journal" /> },
          { path: 'progress', element: <ModulePlaceholderPage module="Progress" /> },
          { path: 'settings', element: <ModulePlaceholderPage module="Settings" showTimezone /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
