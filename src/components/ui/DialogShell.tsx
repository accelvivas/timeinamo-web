import { useEffect, useId, useRef, type ReactNode, type SyntheticEvent } from 'react'
import { X } from 'lucide-react'

interface DialogShellProps {
  open: boolean
  title: string
  description: string
  size?: 'default' | 'wide'
  disableClose?: boolean
  children?: ReactNode
  onClose: () => void
}

export function DialogShell({
  open,
  title,
  description,
  size = 'default',
  disableClose = false,
  children,
  onClose,
}: DialogShellProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      dialog.showModal()
    }
    if (!open && dialog.open) {
      dialog.close()
      const previous = previousFocusRef.current
      previousFocusRef.current = null
      if (previous && previous.isConnected) {
        previous.focus()
      }
    }
  }, [open])

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    if (disableClose) {
      event.preventDefault()
      return
    }
    onClose()
  }

  const handleClose = () => {
    const previous = previousFocusRef.current
    previousFocusRef.current = null
    if (previous && previous.isConnected) {
      previous.focus()
    }
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className={size === 'wide' ? 'dialog dialog--wide' : 'dialog'}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={handleCancel}
      onClose={handleClose}
    >
      <div className="dialog__header">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          type="button"
          onClick={onClose}
          disabled={disableClose}
          aria-label="Close dialog"
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <p id={descriptionId}>{description}</p>
      {children && <div className="dialog__actions">{children}</div>}
    </dialog>
  )
}
