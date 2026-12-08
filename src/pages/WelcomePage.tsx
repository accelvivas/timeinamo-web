import { ArrowRight, ShieldCheck } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { WelcomeProductPreview } from '../components/onboarding/WelcomeProductPreview'
import { SetupStateScreen } from '../components/SetupStateScreen'
import { Button } from '../components/ui/Button'
import { useLocalSetupState } from '../hooks/useLocalSetupState'

export function WelcomePage() {
  const setup = useLocalSetupState()
  const navigate = useNavigate()

  if (setup.phase === 'loading') return <SetupStateScreen state="loading" />
  if (setup.phase === 'error') return <SetupStateScreen state="error" />
  if (setup.snapshot.status === 'complete') return <Navigate to="/" replace />
  if (setup.snapshot.status === 'malformed') return <Navigate to="/onboarding/profile" replace />

  return (
    <main className="welcome-page">
      <div className="welcome-shell">
        <section className="welcome-intro" aria-labelledby="welcome-headline">
          <div className="welcome-brand">
            <img className="welcome-brand__logo" src="/icons/timeinamo-96.png" alt="" />
            <div>
              <span className="welcome-brand__name">TimeInamo</span>
              <span className="welcome-brand__tagline">Track Time. Record Progress.</span>
            </div>
          </div>

          <div className="welcome-copy">
            <h1 id="welcome-headline">Make every work hour count.</h1>
            <p className="welcome-copy__lead">
              Your personal workspace for tracking attendance, recording daily accomplishments, and
              monitoring internship progress.
            </p>
          </div>

          <div className="welcome-cta">
            <Button onClick={() => navigate('/onboarding/profile')}>
              Get Started <ArrowRight aria-hidden="true" />
            </Button>
            <p className="welcome-cta__subtext">
              No account required. Your records stay on this device.
            </p>
          </div>

          <aside className="welcome-privacy" aria-label="Local storage notice">
            <ShieldCheck aria-hidden="true" />
            <p>
              Your profile and work records are saved in this browser on this device. Clearing
              browser data may remove them. Your records won&apos;t automatically sync to other
              devices.
            </p>
          </aside>
        </section>

        <WelcomeProductPreview />
      </div>
    </main>
  )
}
