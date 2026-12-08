import { lazy } from 'react'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { OnboardingGuard } from '../components/OnboardingGuard'
import { RouteLoadingBoundary } from '../components/RouteLoadingBoundary'
import { AppLayout } from '../layouts/AppLayout'

const DashboardPage = lazy(() =>
  import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const AttendancePage = lazy(() =>
  import('../pages/AttendancePage').then((m) => ({ default: m.AttendancePage })),
)
const JournalPage = lazy(() =>
  import('../pages/JournalPage').then((m) => ({ default: m.JournalPage })),
)
const ProgressPage = lazy(() =>
  import('../pages/ProgressPage').then((m) => ({ default: m.ProgressPage })),
)
const ReportsPage = lazy(() =>
  import('../pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
)
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const WelcomePage = lazy(() =>
  import('../pages/WelcomePage').then((m) => ({ default: m.WelcomePage })),
)
const OnboardingProfilePage = lazy(() =>
  import('../pages/OnboardingProfilePage').then((m) => ({ default: m.OnboardingProfilePage })),
)
const OnboardingPreferencesPage = lazy(() =>
  import('../pages/OnboardingPreferencesPage').then((m) => ({
    default: m.OnboardingPreferencesPage,
  })),
)
const OnboardingCompletePage = lazy(() =>
  import('../pages/OnboardingCompletePage').then((m) => ({ default: m.OnboardingCompletePage })),
)
const NotFoundPage = lazy(() =>
  import('../pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)

export const router = createBrowserRouter([
  {
    path: '/welcome',
    element: (
      <RouteLoadingBoundary>
        <WelcomePage />
      </RouteLoadingBoundary>
    ),
  },
  {
    path: '/onboarding',
    element: <Navigate to="/welcome" replace />,
  },
  {
    path: '/onboarding/profile',
    element: (
      <RouteLoadingBoundary>
        <OnboardingProfilePage />
      </RouteLoadingBoundary>
    ),
  },
  {
    path: '/onboarding/preferences',
    element: (
      <RouteLoadingBoundary>
        <OnboardingPreferencesPage />
      </RouteLoadingBoundary>
    ),
  },
  {
    path: '/onboarding/complete',
    element: (
      <RouteLoadingBoundary>
        <OnboardingCompletePage />
      </RouteLoadingBoundary>
    ),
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
