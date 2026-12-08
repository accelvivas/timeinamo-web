import { Navigate, Outlet } from 'react-router-dom'
import { SetupStateScreen } from './SetupStateScreen'
import { useLocalSetupState } from '../hooks/useLocalSetupState'

export function OnboardingGuard() {
  const setup = useLocalSetupState()

  if (setup.phase === 'loading') {
    return <SetupStateScreen state="loading" />
  }

  if (setup.phase === 'error') {
    return <SetupStateScreen state="error" />
  }

  if (setup.snapshot.status === 'malformed') {
    return <Navigate to="/onboarding/profile" replace />
  }

  if (setup.snapshot.status !== 'complete') {
    return <Navigate to="/welcome" replace />
  }

  return <Outlet />
}
