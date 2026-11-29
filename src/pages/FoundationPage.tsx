import { Database, HardDrive, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { DialogShell } from '../components/ui/DialogShell'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'
import { StatusIndicator } from '../components/ui/StatusIndicator'
import { useDatabaseStatus } from '../hooks/useDatabaseStatus'

const statusCopy = {
  initializing: 'Preparing local storage...',
  ready: 'Local storage ready',
  error: 'Local storage unavailable',
} as const

export function FoundationPage() {
  const databaseStatus = useDatabaseStatus()
  const [storageDialogOpen, setStorageDialogOpen] = useState(false)

  return (
    <div className="page-stack">
      <PageSectionHeader
        eyebrow="Workspace"
        title="Home"
        description="Your personal work and OJT tracking workspace. Module features are not configured yet."
      />

      <section className="foundation-panel" aria-labelledby="foundation-title">
        <div className="foundation-panel__heading">
          <div>
            <h2 id="foundation-title">Application foundation</h2>
            <p>Local-first storage and offline shell status for this device.</p>
          </div>
          <StatusIndicator
            tone={databaseStatus === 'ready' ? 'success' : databaseStatus === 'error' ? 'danger' : 'neutral'}
            label={statusCopy[databaseStatus]}
          />
        </div>

        <dl className="system-list">
          <div>
            <dt><Database aria-hidden="true" /> Local database</dt>
            <dd>{statusCopy[databaseStatus]}</dd>
          </div>
          <div>
            <dt><WifiOff aria-hidden="true" /> Application shell</dt>
            <dd>Prepared for offline use</dd>
          </div>
          <div>
            <dt><HardDrive aria-hidden="true" /> Record location</dt>
            <dd>This browser and device</dd>
          </div>
        </dl>

        <div className="foundation-panel__footer">
          <p>Attendance, journal, and progress tools are intentionally unfinished.</p>
          <Button variant="secondary" onClick={() => setStorageDialogOpen(true)}>
            About local storage
          </Button>
        </div>
      </section>

      <DialogShell
        open={storageDialogOpen}
        title="Your records stay on this device"
        description="TimeInamo uses this browser's local database. Records may be lost if site data is cleared or browser storage is evicted. Backup and export tools will be added in a later module."
        onClose={() => setStorageDialogOpen(false)}
      >
        <Button variant="primary" onClick={() => setStorageDialogOpen(false)}>Understood</Button>
      </DialogShell>
    </div>
  )
}
