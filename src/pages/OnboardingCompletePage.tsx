import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { SetupStateScreen } from '../components/SetupStateScreen'
import { Button } from '../components/ui/Button'
import { useLocalSetupState } from '../hooks/useLocalSetupState'

interface CompleteLocationState {
  justCompleted?: boolean
  firstName?: string
}

export function OnboardingCompletePage() {
  const setup = useLocalSetupState()
  const navigate = useNavigate()
  const location = useLocation()
  const state = (location.state ?? null) as CompleteLocationState | null

  if (setup.phase === 'loading') return <SetupStateScreen state="loading" />
  if (setup.phase === 'error') return <SetupStateScreen state="error" />
  if (setup.snapshot.status !== 'complete') return <Navigate to="/welcome" replace />
  if (!state?.justCompleted) return <Navigate to="/" replace />

  const firstName = state.firstName || setup.snapshot.firstName || 'there'

  return (
    <main className="onboarding-page onboarding-complete-page">
      <header className="onboarding-header">
        <Brand />
      </header>

      <section className="onboarding-complete-card" aria-labelledby="complete-heading">
        <div className="onboarding-complete-card__icon" aria-hidden="true">
          <CheckCircle2 />
        </div>
        <p className="eyebrow">Workspace ready</p>
        <h1 id="complete-heading">You&apos;re all set, {firstName}.</h1>
        <p>
          Your TimeInamo workspace is ready. Start tracking your working hours, documenting your
          progress, and building your daily work record.
        </p>
        <Button onClick={() => navigate('/', { replace: true })}>
          Go to Dashboard <ArrowRight aria-hidden="true" />
        </Button>
      </section>
    </main>
  )
}
