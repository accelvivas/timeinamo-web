import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Download,
  HardDrive,
  ShieldAlert,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import {
  BackupOperationError,
  exportCompleteBackup,
  getPersistentStorageStatus,
  parseAndValidateBackupFile,
  requestPersistentStorage,
  restoreBackupAtomically,
  type BackupPreview,
  type PersistentStorageStatus,
} from '../../services/backupService'
import { triggerTextDownload } from '../../utils/attendanceExport'
import { formatInstant } from '../../utils/dateTime'

interface DataBackupSectionProps {
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
}

export function DataBackupSection({ timezone, timeFormat }: DataBackupSectionProps) {
  const [storageStatus, setStorageStatus] = useState<PersistentStorageStatus>({
    supported: false,
    persisted: false,
  })
  const [requestingPersist, setRequestingPersist] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [validating, setValidating] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [preview, setPreview] = useState<BackupPreview | null>(null)
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const restoreLockRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void getPersistentStorageStatus().then((result) => {
      if (active) setStorageStatus(result)
    })
    return () => {
      active = false
    }
  }, [])

  const handleRequestPersistence = async () => {
    setRequestingPersist(true)
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const result = await requestPersistentStorage()
      setStorageStatus(result)
      setStatusMessage(
        result.persisted
          ? 'Browser persistent storage granted. Continue exporting regular backups for safety.'
          : 'Browser declined persistent storage or manages eviction automatically. Export regular backups to protect your records.',
      )
    } finally {
      setRequestingPersist(false)
    }
  }

  const handleExportBackup = async () => {
    setExporting(true)
    setStatusMessage(null)
    setErrorMessage(null)
    try {
      const { filename, json, payload } = await exportCompleteBackup()
      triggerTextDownload(filename, json, 'application/json;charset=utf-8')
      const counts = payload.metadata.recordCounts
      setStatusMessage(
        `Backup exported (${filename}): ${counts.attendanceSessions} attendance sessions, ${counts.attendanceCorrections} correction entries, and ${counts.activityLogs} journal entries.`,
      )
    } catch (error) {
      setErrorMessage(
        error instanceof BackupOperationError
          ? error.message
          : 'Could not export your local backup. No records were changed.',
      )
    } finally {
      setExporting(false)
    }
  }

  const handleSelectRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setValidating(true)
    setStatusMessage(null)
    setErrorMessage(null)
    setConfirmReplaceChecked(false)
    try {
      const validatedPreview = await parseAndValidateBackupFile(file)
      setPreview(validatedPreview)
    } catch (error) {
      setErrorMessage(
        error instanceof BackupOperationError
          ? error.message
          : 'The selected backup file could not be validated.',
      )
    } finally {
      setValidating(false)
    }
  }

  const handleConfirmRestore = async () => {
    if (!preview || !confirmReplaceChecked || restoreLockRef.current || restoring) return
    restoreLockRef.current = true
    setRestoring(true)
    setErrorMessage(null)
    try {
      await restoreBackupAtomically(preview.payload)
      const counts = preview.payload.metadata.recordCounts
      setPreview(null)
      setConfirmReplaceChecked(false)
      setStatusMessage(
        `Backup restored cleanly: ${counts.attendanceSessions} attendance sessions, ${counts.attendanceCorrections} correction entries, and ${counts.activityLogs} journal entries are now loaded.`,
      )
    } catch (error) {
      setErrorMessage(
        error instanceof BackupOperationError
          ? error.message
          : 'Restore failed and was rolled back. Your existing local records remain intact.',
      )
      setPreview(null)
    } finally {
      restoreLockRef.current = false
      setRestoring(false)
    }
  }

  return (
    <section className="foundation-panel" aria-labelledby="settings-backup-title">
      <div className="foundation-panel__heading">
        <div>
          <h2 id="settings-backup-title">Data &amp; Backup</h2>
          <p>
            Export a portable JSON backup of your profile, attendance sessions, manual entries,
            correction history, and journal records, or restore from a previous backup file.
          </p>
        </div>
        <span
          className={`history-badge ${
            storageStatus.persisted ? 'history-badge--manual' : 'history-badge--neutral'
          }`}
        >
          {storageStatus.persisted ? 'Persistent storage active' : 'Standard browser storage'}
        </span>
      </div>

      {statusMessage && (
        <p className="attendance-success backup-status" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{statusMessage}</span>
        </p>
      )}

      {errorMessage && (
        <div className="form-error backup-status" role="alert">
          <AlertTriangle aria-hidden="true" />
          <p>{errorMessage}</p>
        </div>
      )}

      <dl className="system-list">
        <div>
          <dt>
            <Download aria-hidden="true" /> Export complete backup
          </dt>
          <dd className="backup-row-dd">
            <p>
              Downloads an unencrypted JSON file containing your readable personal profile, work
              settings, attendance sessions, correction history, and journal entries. Store it
              privately.
            </p>
            <Button onClick={handleExportBackup} disabled={exporting}>
              <Download aria-hidden="true" />
              {exporting ? 'Preparing backup...' : 'Export Backup (JSON)'}
            </Button>
          </dd>
        </div>

        <div>
          <dt>
            <Upload aria-hidden="true" /> Restore from backup
          </dt>
          <dd className="backup-row-dd">
            <p>
              Validates the backup file before making any changes. Restoration replaces local data
              atomically—existing records are never cleared unless validation succeeds.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              onChange={handleSelectRestoreFile}
              aria-label="Choose TimeInamo JSON backup file"
            />
            <Button
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={validating || restoring}
            >
              <ArchiveRestore aria-hidden="true" />
              {validating ? 'Validating file...' : 'Choose Backup File'}
            </Button>
          </dd>
        </div>

        <div>
          <dt>
            <HardDrive aria-hidden="true" /> Browser storage protection
          </dt>
          <dd className="backup-row-dd">
            <p>
              Browser storage is never guaranteed permanent—clearing site data or device storage
              pressure can remove local records. Export backups regularly.
            </p>
            {storageStatus.supported && !storageStatus.persisted && (
              <Button
                variant="secondary"
                onClick={handleRequestPersistence}
                disabled={requestingPersist}
              >
                {requestingPersist ? 'Requesting...' : 'Request persistent storage'}
              </Button>
            )}
          </dd>
        </div>
      </dl>

      <DialogShell
        open={preview !== null}
        size="wide"
        title="Review backup before restoring"
        description="This backup passed format and integrity validation. Confirming will replace all current local TimeInamo data in this browser atomically."
        disableClose={restoring}
        onClose={() => {
          if (!restoring) {
            setPreview(null)
            setConfirmReplaceChecked(false)
          }
        }}
      >
        {preview && (
          <div className="manual-dialog">
            <dl className="manual-review-summary">
              <div>
                <dt>Backup file</dt>
                <dd>{preview.filename}</dd>
              </div>
              <div>
                <dt>Profile</dt>
                <dd>{preview.profileName}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatInstant(preview.createdAt, timezone, timeFormat)}</dd>
              </div>
              <div>
                <dt>Attendance sessions</dt>
                <dd>
                  {preview.payload.metadata.recordCounts.attendanceSessions} total (
                  {preview.manualSessionCount} manual)
                </dd>
              </div>
              <div>
                <dt>Correction history</dt>
                <dd>{preview.payload.metadata.recordCounts.attendanceCorrections} audit entries</dd>
              </div>
              <div>
                <dt>Journal entries</dt>
                <dd>{preview.payload.metadata.recordCounts.activityLogs} entries</dd>
              </div>
            </dl>

            {preview.warnings.length > 0 && (
              <div className="detail-warning" role="status">
                <ShieldAlert aria-hidden="true" />
                <div>
                  <strong>Before you restore</strong>
                  {preview.warnings.map((warning) => (
                    <p key={warning}>{warning}</p>
                  ))}
                </div>
              </div>
            )}

            <label className="manual-checkbox">
              <input
                type="checkbox"
                checked={confirmReplaceChecked}
                onChange={(event) => setConfirmReplaceChecked(event.target.checked)}
                disabled={restoring}
              />
              <span>
                I understand this will replace my current local browser data with this backup.
              </span>
            </label>

            <div className="dialog-choice-actions">
              <Button
                variant="secondary"
                onClick={() => {
                  setPreview(null)
                  setConfirmReplaceChecked(false)
                }}
                disabled={restoring}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={handleConfirmRestore}
                disabled={!confirmReplaceChecked || restoring}
              >
                <ArchiveRestore aria-hidden="true" />
                {restoring ? 'Restoring...' : 'Restore Backup'}
              </Button>
            </div>
          </div>
        )}
      </DialogShell>
    </section>
  )
}
