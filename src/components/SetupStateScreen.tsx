import { AlertTriangle } from 'lucide-react'
import { Brand } from './Brand'
import { Button } from './ui/Button'
import { useDatabaseError } from '../hooks/useDatabaseError'

export function SetupStateScreen({ state }: { state: 'loading' | 'error' }) {
  const databaseError = useDatabaseError()
  const migrationFailed = databaseError instanceof Error
    && (databaseError.name === 'UpgradeError' || databaseError.message.toLowerCase().includes('upgrade'))
  return (
    <main className="setup-state">
      <Brand />
      {state === 'loading' ? (
        <div className="setup-state__message" role="status" aria-live="polite">
          <span className="loading-state__bar" aria-hidden="true" />
          <h1>Opening your local workspace</h1>
          <p>Checking this browser for an existing TimeInamo profile.</p>
        </div>
      ) : (
        <div className="setup-state__message" role="alert">
          <AlertTriangle aria-hidden="true" />
          <h1>{migrationFailed ? 'Local data upgrade could not finish' : 'Local storage is unavailable'}</h1>
          <p>{migrationFailed
            ? 'TimeInamo stopped before changing your records. Prior data was not wiped. Close other TimeInamo tabs and try again.'
            : 'TimeInamo cannot safely continue without browser storage. Check private-browsing restrictions, site permissions, or available device storage, then try again.'}</p>
          <Button variant="secondary" onClick={() => window.location.reload()}>Try again</Button>
        </div>
      )}
    </main>
  )
}
