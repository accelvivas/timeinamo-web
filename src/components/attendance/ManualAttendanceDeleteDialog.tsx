import { AlertTriangle, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import {
  deleteManualAttendance,
  ManualAttendanceError,
} from '../../services/manualAttendanceService'
import type { AttendanceSession, EntityId } from '../../types/domain'
import { formatDurationHuman } from '../../utils/attendanceCorrection'
import { formatDateKey, formatTimeInZone } from '../../utils/dateTime'
import { selectSessionDurations } from '../../utils/sessionDuration'

interface ManualAttendanceDeleteDialogProps {
  session: AttendanceSession | null
  profileId: EntityId
  profileName: string
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
  onClose: () => void
  onDeleted: () => void
}

export function ManualAttendanceDeleteDialog({
  session,
  profileId,
  profileName,
  timezone,
  timeFormat,
  onClose,
  onDeleted,
}: ManualAttendanceDeleteDialogProps) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deleteLockRef = useRef(false)

  const handleConfirmDelete = async () => {
    if (!session || deleteLockRef.current || deleting) return
    deleteLockRef.current = true
    setDeleting(true)
    setError(null)
    try {
      await deleteManualAttendance(
        session.id,
        profileId,
        `Local user (${profileName}) on this browser`,
      )
      onDeleted()
    } catch (err) {
      setError(
        err instanceof ManualAttendanceError
          ? err.message
          : 'The record could not be deleted from local storage. Please try again.',
      )
    } finally {
      deleteLockRef.current = false
      setDeleting(false)
    }
  }

  const credited = session ? selectSessionDurations(session, []).creditedMilliseconds : 0

  return (
    <DialogShell
      open={session !== null}
      title="Delete manual attendance record?"
      description="Deleting this manual attendance record will permanently remove it and subtract its credited hours from your OJT progress totals. Other attendance records will not be affected."
      disableClose={deleting}
      onClose={() => {
        if (!deleting) {
          setError(null)
          onClose()
        }
      }}
    >
      <div className="timeout-confirm-dialog">
        {session && (
          <div className="journal-delete-preview">
            <strong>
              {formatDateKey(session.workDate)} ·{' '}
              {formatTimeInZone(session.timeIn, timezone, timeFormat)} –{' '}
              {session.timeOut
                ? formatTimeInZone(session.timeOut, timezone, timeFormat)
                : 'No Time Out'}
            </strong>
            <span>{formatDurationHuman(credited)} credited · Manual Entry</span>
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
            {deleting ? 'Deleting...' : 'Delete record'}
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}
