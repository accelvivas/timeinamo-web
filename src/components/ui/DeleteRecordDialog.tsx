import { AlertTriangle, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from './Button'
import { DialogShell } from './DialogShell'

export type DeleteRecordKind = 'attendance' | 'journal' | 'generic'

interface DeleteRecordDialogProps {
  open: boolean
  kind: DeleteRecordKind
  recordTitle: string
  recordMeta?: string
  onCancel: () => void
  onConfirm: () => Promise<void>
}

const KIND_DESCRIPTIONS: Record<DeleteRecordKind, string> = {
  attendance:
    'Deleting this attendance record will remove its credited hours from your OJT progress.',
  journal: 'This journal entry will be removed from your work history.',
  generic: 'Are you sure you want to delete this record? This action cannot be undone.',
}

export function DeleteRecordDialog({
  open,
  kind,
  recordTitle,
  recordMeta,
  onCancel,
  onConfirm,
}: DeleteRecordDialogProps) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deleteLockRef = useRef(false)

  useEffect(() => {
    if (!open) {
      setError(null)
      setDeleting(false)
      deleteLockRef.current = false
    }
  }, [open])

  const handleConfirm = async () => {
    if (deleteLockRef.current || deleting) return
    deleteLockRef.current = true
    setDeleting(true)
    setError(null)
    try {
      await onConfirm()
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to delete the record. Please try again.',
      )
    } finally {
      deleteLockRef.current = false
      setDeleting(false)
    }
  }

  return (
    <DialogShell
      open={open}
      title="Delete this record?"
      description={KIND_DESCRIPTIONS[kind]}
      disableClose={deleting}
      onClose={() => {
        if (!deleting) {
          setError(null)
          onCancel()
        }
      }}
    >
      <div className="timeout-confirm-dialog">
        {recordTitle && (
          <div className="journal-delete-preview">
            <strong>{recordTitle}</strong>
            {recordMeta && <span>{recordMeta}</span>}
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
              onCancel()
            }}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button variant="danger" onClick={handleConfirm} disabled={deleting}>
            <Trash2 aria-hidden="true" />
            {deleting ? 'Deleting...' : 'Delete Record'}
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}
