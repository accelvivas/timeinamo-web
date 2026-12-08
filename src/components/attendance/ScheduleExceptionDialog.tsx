import { AlertTriangle, CalendarOff, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import {
  saveScheduleException,
  SCHEDULE_EXCEPTION_LABELS,
  ScheduleExceptionError,
} from '../../services/scheduleExceptionService'
import type { EntityId, ISODate, ScheduleException, ScheduleExceptionType } from '../../types/domain'
import { formatDateKey } from '../../utils/dateTime'

interface ScheduleExceptionDialogProps {
  open: boolean
  profileId: EntityId
  dateKey: ISODate
  defaultDailyMinutes: number
  existingException?: ScheduleException | null
  onClose: () => void
  onSaved: (saved: ScheduleException) => void
}

const EXCEPTION_TYPES: ScheduleExceptionType[] = [
  'holiday',
  'nonworking-day',
  'planned-leave',
  'custom-workday',
  'adjusted-schedule',
]

export function ScheduleExceptionDialog({
  open,
  profileId,
  dateKey,
  defaultDailyMinutes,
  existingException = null,
  onClose,
  onSaved,
}: ScheduleExceptionDialogProps) {
  const [exceptionType, setExceptionType] = useState<ScheduleExceptionType>('holiday')
  const [expectedMinutesInput, setExpectedMinutesInput] = useState(
    String(Math.max(60, defaultDailyMinutes || 420)),
  )
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const saveLockRef = useRef(false)

  useEffect(() => {
    if (!open) return
    if (existingException) {
      setExceptionType(existingException.exceptionType)
      setExpectedMinutesInput(
        String(existingException.expectedWorkMinutes ?? Math.max(60, defaultDailyMinutes || 420)),
      )
      setNotes(existingException.notes ?? '')
    } else {
      setExceptionType('holiday')
      setExpectedMinutesInput(String(Math.max(60, defaultDailyMinutes || 420)))
      setNotes('')
    }
    setError(null)
  }, [open, existingException, dateKey, defaultDailyMinutes])

  const isWorkingOverride =
    exceptionType === 'custom-workday' || exceptionType === 'adjusted-schedule'

  const handleSave = async () => {
    if (saveLockRef.current || saving) return
    saveLockRef.current = true
    setSaving(true)
    setError(null)
    try {
      const saved = await saveScheduleException({
        profileId,
        exceptionDate: dateKey,
        exceptionType,
        expectedWorkMinutes: isWorkingOverride ? Number(expectedMinutesInput) : undefined,
        notes,
      })
      onSaved(saved)
    } catch (err) {
      setError(
        err instanceof ScheduleExceptionError
          ? err.message
          : 'Could not save the schedule exception.',
      )
    } finally {
      saveLockRef.current = false
      setSaving(false)
    }
  }

  return (
    <DialogShell
      open={open}
      title={existingException ? 'Edit schedule exception' : 'Add schedule exception'}
      description={`Personal planning note for ${formatDateKey(dateKey)}. Schedule exceptions update completion forecasts without creating, modifying, or deleting actual attendance records.`}
      disableClose={saving}
      onClose={() => {
        if (!saving) onClose()
      }}
    >
      <div className="manual-dialog">
        <div className="field field--full">
          <label htmlFor="exception-type">Exception type</label>
          <select
            id="exception-type"
            value={exceptionType}
            onChange={(e) => setExceptionType(e.target.value as ScheduleExceptionType)}
          >
            {EXCEPTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {SCHEDULE_EXCEPTION_LABELS[type]}
              </option>
            ))}
          </select>
          <p className="field__support">
            {isWorkingOverride
              ? 'Includes this date in future completion forecasts using your expected credited minutes.'
              : 'Excludes this date from future projected workdays. Personal planning label only—not employer approval.'}
          </p>
        </div>

        {isWorkingOverride && (
          <div className="field field--full">
            <label htmlFor="exception-expected-minutes">Expected credited minutes</label>
            <input
              id="exception-expected-minutes"
              type="number"
              min={1}
              max={1440}
              step={15}
              inputMode="numeric"
              value={expectedMinutesInput}
              onChange={(e) => setExpectedMinutesInput(e.target.value)}
            />
            <p className="field__support">
              Used for completion-date forecasting only (e.g., 240 = 4 hours, 420 = 7 hours).
            </p>
          </div>
        )}

        <div className="field field--full">
          <label htmlFor="exception-notes">Notes (optional)</label>
          <input
            id="exception-notes"
            type="text"
            maxLength={500}
            placeholder="e.g., Company holiday, school exam day, half-day schedule"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {error && (
          <div className="form-error" role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{error}</p>
          </div>
        )}

        <div className="dialog-choice-actions">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {existingException ? <Save aria-hidden="true" /> : <CalendarOff aria-hidden="true" />}
            {saving ? 'Saving...' : 'Save Exception'}
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}
