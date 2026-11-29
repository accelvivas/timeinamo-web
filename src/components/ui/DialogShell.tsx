import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface DialogShellProps {
  open: boolean
  title: string
  description: string
  children?: ReactNode
  onClose: () => void
}

export function DialogShell({ open, title, description, children, onClose }: DialogShellProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={onClose}
      onClose={onClose}
    >
      <div className="dialog__header">
        <h2 id={titleId}>{title}</h2>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close dialog">
          <X aria-hidden="true" />
        </button>
      </div>
      <p id={descriptionId}>{description}</p>
      {children && <div className="dialog__actions">{children}</div>}
    </dialog>
  )
}
