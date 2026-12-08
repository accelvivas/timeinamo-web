import { AlertTriangle, LogOut } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'

interface TimeOutConfirmDialogProps {
  open: boolean
  isSubmitting: boolean
  errorMessage?: string | null
  onCancel: () => void
  onConfirm: () => Promise<void> | void
}

export function TimeOutConfirmDialog({
  open,
  isSubmitting,
  errorMessage,
  onCancel,
  onConfirm,
}: TimeOutConfirmDialogProps) {
  const submitLockRef = useRef(false)

  const handleConfirmClick = async () => {
    if (submitLockRef.current || isSubmitting) return
    submitLockRef.current = true
    try {
      await onConfirm()
    } finally {
      submitLockRef.current = false
    }
  }

  return (
    <DialogShell
      open={open}
      title="End your work session?"
      description="Are you sure you want to time out? This will end your current work session and save your recorded working hours."
      disableClose={isSubmitting}
      onClose={() => {
        if (!isSubmitting) onCancel()
      }}
    >
      <div className="timeout-confirm-dialog">
        {errorMessage && (
          <div className="form-error" role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{errorMessage}</p>
          </div>
        )}
        <div className="dialog-choice-actions">
          <Button variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleConfirmClick} disabled={isSubmitting}>
            <LogOut aria-hidden="true" />
            {isSubmitting ? 'Saving...' : 'Confirm Time Out'}
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}
