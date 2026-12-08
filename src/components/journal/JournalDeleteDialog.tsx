import { AlertTriangle, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import { deleteJournalEntry } from '../../services/journalService'
import type { ActivityLog } from '../../types/domain'
import { formatDateKey } from '../../utils/dateTime'

interface JournalDeleteDialogProps {
  log: ActivityLog | null
  onClose: () => void
  onDeleted: (deletedTitle: string) => void
}

export function JournalDeleteDialog({ log, onClose, onDeleted }: JournalDeleteDialogProps) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deleteLockRef = useRef(false)

  const handleConfirmDelete = async () => {
    if (!log || deleteLockRef.current || deleting) return
    deleteLockRef.current = true
    setDeleting(true)
    setError(null)
    try {
      await deleteJournalEntry(log.id)
      onDeleted(log.title)
    } catch (err) {
      console.error('Failed to delete journal entry.', err)
      setError('This journal entry could not be deleted from local storage. Please try again.')
    } finally {
      deleteLockRef.current = false
      setDeleting(false)
    }
  }

  return (
    <DialogShell
      open={log !== null}
      title="Delete journal entry?"
      description="This permanently removes the journal entry and any unsaved draft for it from this browser. Your recorded attendance hours will not be changed."
      disableClose={deleting}
      onClose={() => {
        if (!deleting) {
          setError(null)
          onClose()
        }
      }}
    >
      <div className="timeout-confirm-dialog">
        {log && (
          <div className="journal-delete-preview">
            <strong>{log.title}</strong>
            <span>{formatDateKey(log.activityDate)}</span>
          </div>
        )}
        {error && (
          <div className="form-error" role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}
        <div className="dialog-choice-actions">
          <Button
            variant="secondary"
            onClick={() => {
              setError(null)
              onClose()
            }}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button variant="danger" onClick={handleConfirmDelete} disabled={deleting}>
            <Trash2 aria-hidden="true" />
            {deleting ? 'Deleting...' : 'Delete entry'}
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}
