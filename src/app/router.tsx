import { createBrowserRouter, Navigate } from 'react-router-dom'
import { OnboardingGuard } from '../components/OnboardingGuard'
import { AppLayout } from '../layouts/AppLayout'
import { AttendancePage } from '../pages/AttendancePage'
import { DashboardPage } from '../pages/DashboardPage'
import { JournalPage } from '../pages/JournalPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OnboardingCompletePage } from '../pages/OnboardingCompletePage'
import { OnboardingPreferencesPage } from '../pages/OnboardingPreferencesPage'
import { OnboardingProfilePage } from '../pages/OnboardingProfilePage'
import { ProgressPage } from '../pages/ProgressPage'
import { ReportsPage } from '../pages/ReportsPage'
import { SettingsPage } from '../pages/SettingsPage'
import { WelcomePage } from '../pages/WelcomePage'

export const router = createBrowserRouter([
  {
    path: '/welcome',
    element: <WelcomePage />,
  },
  {
    path: '/onboarding',
    element: <Navigate to="/welcome" replace />,
  },
  {
    path: '/onboarding/profile',
    element: <OnboardingProfilePage />,
  },
  {
    path: '/onboarding/preferences',
    element: <OnboardingPreferencesPage />,
  },
  {
    path: '/onboarding/complete',
    element: <OnboardingCompletePage />,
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
          { path: 'work-session', element: <Navigate to="/attendance" replace /> },
          { path: 'journal', element: <JournalPage /> },
          { path: 'progress', element: <ProgressPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
