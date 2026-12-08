import { AlertTriangle, ArrowLeft, CheckCircle2, Eye, Info, Save } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import {
  ManualAttendanceError,
  saveManualAttendance,
} from '../../services/manualAttendanceService'
import type { AttendanceSession, EntityId, ISODate, WorkSettings } from '../../types/domain'
import { formatDurationHuman } from '../../utils/attendanceCorrection'
import {
  formatDateKey,
  formatInstant,
  formatInstantToLocalInput,
  getLocalDateKey,
  spansMultipleLocalDates,
} from '../../utils/dateTime'
import {
  MAX_MANUAL_DESCRIPTION_LENGTH,
  MAX_MANUAL_NOTES_LENGTH,
  validateManualAttendanceInput,
  type ValidatedManualAttendance,
} from '../../utils/manualAttendance'
import { selectSessionDurations } from '../../utils/sessionDuration'

type BreakPreset = '0' | '30' | '60' | 'custom'

interface ManualAttendanceDialogProps {
  open: boolean
  profileId: EntityId
  profileName: string
  settings: WorkSettings
  timeFormat?: '12-hour' | '24-hour'
  initialDate: ISODate
  editingSession?: AttendanceSession | null
  onClose: () => void
  onSaved: (session: AttendanceSession, mode: 'created' | 'updated') => void
  onInspectConflict?: (sessionId: EntityId) => void
}

function resolveBreakPreset(minutes: number): BreakPreset {
  if (minutes === 0) return '0'
  if (minutes === 30) return '30'
  if (minutes === 60) return '60'
  return 'custom'
}

export function ManualAttendanceDialog({
  open,
  profileId,
  profileName,
  settings,
  timeFormat,
  initialDate,
  editingSession = null,
  onClose,
  onSaved,
  onInspectConflict,
}: ManualAttendanceDialogProps) {
  const timezone = settings.timezone || 'Asia/Manila'
  const todayKey = getLocalDateKey(Date.now(), timezone)

  const [step, setStep] = useState<'form' | 'review'>('form')
  const [workDate, setWorkDate] = useState(initialDate)
  const [timeIn, setTimeIn] = useState(settings.workStart || '08:00')
  const [endDate, setEndDate] = useState(initialDate)
  const [timeOut, setTimeOut] = useState(settings.workEnd || '16:00')
  const [breakPreset, setBreakPreset] = useState<BreakPreset>(
    resolveBreakPreset(settings.defaultBreakMinutes),
  )
  const [customBreakInput, setCustomBreakInput] = useState(String(settings.defaultBreakMinutes))
  const [workDescription, setWorkDescription] = useState('')
  const [notes, setNotes] = useState('')
  const [editReason, setEditReason] = useState('')
  const [updateStartDate, setUpdateStartDate] = useState(false)

  const [errors, setErrors] = useState<string[]>([])
  const [conflictSession, setConflictSession] = useState<AttendanceSession | null>(null)
  const [validatedPlan, setValidatedPlan] = useState<ValidatedManualAttendance | null>(null)
  const [clientRequestId, setClientRequestId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const saveLockRef = useRef(false)
  const initializedKeyRef = useRef<string | null>(null)

  useEffect(() => {
    if (!open) {
      initializedKeyRef.current = null
      setStep('form')
      setErrors([])
      setConflictSession(null)
      setValidatedPlan(null)
      setClientRequestId(null)
      return
    }

    const key = `${editingSession?.id ?? 'new'}:${initialDate}`
    if (initializedKeyRef.current === key) return

    if (editingSession) {
      const startLocal = formatInstantToLocalInput(editingSession.timeIn, timezone)
      const endLocal = editingSession.timeOut
        ? formatInstantToLocalInput(editingSession.timeOut, timezone)
        : startLocal
      const [inDate, inTime] = startLocal.split('T')
      const [outDate, outTime] = endLocal.split('T')
      setWorkDate(inDate || editingSession.workDate)
      setTimeIn(inTime || '08:00')
      setEndDate(outDate || editingSession.workDate)
      setTimeOut(outTime || '16:00')
      setBreakPreset(resolveBreakPreset(editingSession.breakMinutes))
      setCustomBreakInput(String(editingSession.breakMinutes))
      setWorkDescription(editingSession.workDescription ?? '')
      setNotes(editingSession.notes ?? '')
      setEditReason('')
    } else {
      const safeDate = initialDate <= todayKey ? initialDate : todayKey
      setWorkDate(safeDate)
      setTimeIn(settings.workStart || '08:00')
      setEndDate(safeDate)
      setTimeOut(settings.workEnd || '16:00')
      setBreakPreset(resolveBreakPreset(settings.defaultBreakMinutes))
      setCustomBreakInput(String(settings.defaultBreakMinutes))
      setWorkDescription('')
      setNotes('')
      setEditReason('')
    }

    setUpdateStartDate(false)
    setStep('form')
    setErrors([])
    setConflictSession(null)
    setValidatedPlan(null)
    setClientRequestId(null)
    initializedKeyRef.current = key
  }, [open, editingSession, initialDate, todayKey, timezone, settings])

  const resolvedBreakMinutes = useMemo(() => {
    if (breakPreset === '0') return 0
    if (breakPreset === '30') return 30
    if (breakPreset === '60') return 60
    return customBreakInput.trim() === '' ? Number.NaN : Number(customBreakInput)
  }, [breakPreset, customBreakInput])

  const predatesInternshipStart = Boolean(
    settings.internshipStartDate && workDate && workDate < settings.internshipStartDate,
  )

  const livePreview = useMemo(
    () =>
      validateManualAttendanceInput({
        workDate,
        timeIn,
        endDate,
        timeOut,
        breakMinutes: resolvedBreakMinutes,
        workDescription,
        notes,
        timezone,
      }),
    [workDate, timeIn, endDate, timeOut, resolvedBreakMinutes, workDescription, notes, timezone],
  )

  const handleReviewEntry = () => {
    setConflictSession(null)
    const validation = validateManualAttendanceInput({
      workDate,
      timeIn,
      endDate,
      timeOut,
      breakMinutes: resolvedBreakMinutes,
      workDescription,
      notes,
      timezone,
    })

    const nextErrors = validation.valid ? [] : [...validation.errors]
    if (editingSession && editReason.trim().length < 3) {
      nextErrors.push('Enter a short reason (at least 3 characters) for updating this record.')
    }

    if (!validation.valid || nextErrors.length > 0) {
      setErrors(nextErrors)
      return
    }

    setErrors([])
    setValidatedPlan(validation)
    setClientRequestId(crypto.randomUUID())
    setStep('review')
  }

  const handleSave = async () => {
    if (saveLockRef.current || saving) return
    saveLockRef.current = true
    setSaving(true)
    setErrors([])
    setConflictSession(null)

    try {
      const result = await saveManualAttendance({
        profileId,
        editingSessionId: editingSession?.id,
        draft: {
          workDate,
          timeIn,
          endDate,
          timeOut,
          breakMinutes: resolvedBreakMinutes,
          workDescription,
          notes,
          timezone,
        },
        actorLabel: `Local user (${profileName}) on this browser`,
        editReason: editingSession ? editReason : undefined,
        updateInternshipStartDate: predatesInternshipStart && updateStartDate,
        clientRequestId: clientRequestId ?? crypto.randomUUID(),
        timeFormat,
      })
      onSaved(result.session, editingSession ? 'updated' : 'created')
    } catch (error) {
      if (error instanceof ManualAttendanceError) {
        setErrors(error.details.errors ?? [error.message])
        if (error.details.conflictingSession) {
          setConflictSession(error.details.conflictingSession)
        }
        setStep('form')
      } else {
        setErrors(['The attendance record could not be saved. No data was modified.'])
      }
    } finally {
      saveLockRef.current = false
      setSaving(false)
    }
  }

  const previousCredited = editingSession
    ? selectSessionDurations(editingSession, []).creditedMilliseconds
    : null

  return (
    <DialogShell
      open={open}
      size="wide"
      title={
        step === 'review'
          ? 'Review Attendance Entry'
          : editingSession
            ? 'Edit Manual Attendance'
            : 'Add Past Attendance'
      }
      description={
        step === 'review'
          ? 'Are you sure these attendance details are correct? The credited hours will be added to your OJT progress.'
          : 'Record working hours from a previous date to include them in your OJT progress.'
      }
      disableClose={saving}
      onClose={() => {
        if (!saving) onClose()
      }}
    >
      <div className="manual-dialog">
        {step === 'form' && (
          <>
            <div className="manual-form-grid">
              <div className="field">
                <label htmlFor="manual-work-date">Work Date ({timezone})</label>
                <input
                  id="manual-work-date"
                  type="date"
                  max={todayKey}
                  value={workDate}
                  onChange={(event) => {
                    const nextDate = event.target.value
                    const wasSameDay = endDate === workDate
                    setWorkDate(nextDate)
                    if (wasSameDay || endDate < nextDate) {
                      setEndDate(nextDate)
                    }
                  }}
                />
                <p className="field__support">Historical dates only (including dates before setup).</p>
              </div>

              <div className="field">
                <label htmlFor="manual-end-date">Time Out Date</label>
                <input
                  id="manual-end-date"
                  type="date"
                  min={workDate}
                  max={todayKey}
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
                <p className="field__support">
                  Keep the same date, or choose the next date for an overnight shift.
                </p>
              </div>

              <div className="field">
                <label htmlFor="manual-time-in">Time In</label>
                <input
                  id="manual-time-in"
                  type="time"
                  value={timeIn}
                  onChange={(event) => setTimeIn(event.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="manual-time-out">Time Out</label>
                <input
                  id="manual-time-out"
                  type="time"
                  value={timeOut}
                  onChange={(event) => setTimeOut(event.target.value)}
                />
              </div>
            </div>

            {predatesInternshipStart && settings.internshipStartDate && (
              <div className="manual-start-notice" role="status">
                <Info aria-hidden="true" />
                <div>
                  <p>
                    This workday ({formatDateKey(workDate)}) is earlier than your configured OJT
                    start date ({formatDateKey(settings.internshipStartDate)}). The record can still
                    be saved.
                  </p>
                  <label className="manual-checkbox">
                    <input
                      type="checkbox"
                      checked={updateStartDate}
                      onChange={(event) => setUpdateStartDate(event.target.checked)}
                    />
                    <span>Update my configured OJT start date to {formatDateKey(workDate)}</span>
                  </label>
                </div>
              </div>
            )}

            <div className="correction-breaks-panel">
              <span className="field-group__label">Unpaid Break</span>
              <div className="manual-break-choices" role="radiogroup" aria-label="Unpaid break duration">
                {(
                  [
                    { value: '0', label: '0 minutes' },
                    { value: '30', label: '30 minutes' },
                    { value: '60', label: '60 minutes' },
                    { value: 'custom', label: 'Custom' },
                  ] as const
                ).map((option) => (
                  <label key={option.value}>
                    <input
                      type="radio"
                      name="manual-break-preset"
                      checked={breakPreset === option.value}
                      onChange={() => setBreakPreset(option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>

              {breakPreset === 'custom' && (
                <div className="field">
                  <label htmlFor="manual-custom-break">Custom unpaid break (minutes)</label>
                  <input
                    id="manual-custom-break"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={customBreakInput}
                    onChange={(event) => setCustomBreakInput(event.target.value)}
                  />
                </div>
              )}

              <p className="field__support">
                Unpaid break is subtracted once from total elapsed time.
                {livePreview.valid && (
                  <>
                    {' '}
                    Estimated credited:{' '}
                    <strong>{formatDurationHuman(livePreview.durations.creditedMilliseconds)}</strong>
                  </>
                )}
              </p>
            </div>

            <div className="field field--full">
              <label htmlFor="manual-description">Activity / Work Description (optional)</label>
              <input
                id="manual-description"
                type="text"
                maxLength={MAX_MANUAL_DESCRIPTION_LENGTH}
                placeholder="e.g., Assisted with module testing and documentation"
                value={workDescription}
                onChange={(event) => setWorkDescription(event.target.value)}
              />
            </div>

            <div className="field field--full">
              <label htmlFor="manual-notes">Additional Notes (optional)</label>
              <textarea
                id="manual-notes"
                rows={2}
                maxLength={MAX_MANUAL_NOTES_LENGTH}
                placeholder="Optional supporting context for your personal record"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>

            {editingSession && (
              <div className="field field--full">
                <label htmlFor="manual-edit-reason">Reason for editing (required)</label>
                <input
                  id="manual-edit-reason"
                  type="text"
                  maxLength={300}
                  placeholder="e.g., Corrected Time Out from 4:00 PM to 5:00 PM"
                  value={editReason}
                  onChange={(event) => setEditReason(event.target.value)}
                />
              </div>
            )}

            {errors.length > 0 && (
              <div className="form-error" role="alert">
                <AlertTriangle aria-hidden="true" />
                <div>
                  {errors.map((err) => (
                    <p key={err}>{err}</p>
                  ))}
                  {conflictSession && onInspectConflict && (
                    <div className="manual-conflict-action">
                      <Button
                        variant="secondary"
                        onClick={() => onInspectConflict(conflictSession.id)}
                      >
                        <Eye aria-hidden="true" /> View existing record
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="dialog-choice-actions">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={handleReviewEntry}>Review Entry</Button>
            </div>
          </>
        )}

        {step === 'review' && validatedPlan && (
          <>
            <dl className="manual-review-summary">
              <div>
                <dt>Date</dt>
                <dd>{formatDateKey(validatedPlan.workDate)}</dd>
              </div>
              <div>
                <dt>Time In</dt>
                <dd>{formatInstant(validatedPlan.timeInIso, timezone, timeFormat)}</dd>
              </div>
              <div>
                <dt>Time Out</dt>
                <dd>
                  {formatInstant(validatedPlan.timeOutIso, timezone, timeFormat)}
                  {spansMultipleLocalDates(
                    validatedPlan.timeInIso,
                    validatedPlan.timeOutIso,
                    timezone,
                  ) && <span className="history-badge history-badge--neutral">Overnight</span>}
                </dd>
              </div>
              <div>
                <dt>Total Elapsed</dt>
                <dd>{formatDurationHuman(validatedPlan.durations.grossMilliseconds)}</dd>
              </div>
              <div>
                <dt>Unpaid Break</dt>
                <dd>{formatDurationHuman(validatedPlan.durations.unpaidBreakMilliseconds)}</dd>
              </div>
              <div className="manual-review-summary__highlight">
                <dt>Credited Working Hours</dt>
                <dd>
                  <strong>
                    {formatDurationHuman(validatedPlan.durations.creditedMilliseconds)}
                  </strong>
                  {previousCredited !== null && (
                    <small className="utc-subtext">
                      Previous: {formatDurationHuman(previousCredited)}
                    </small>
                  )}
                </dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>Manually Entered (self-reported)</dd>
              </div>
              {validatedPlan.workDescription && (
                <div>
                  <dt>Activity</dt>
                  <dd>{validatedPlan.workDescription}</dd>
                </div>
              )}
              {validatedPlan.notes && (
                <div>
                  <dt>Notes</dt>
                  <dd>{validatedPlan.notes}</dd>
                </div>
              )}
            </dl>

            <p className="audit-limitation-note">
              Manual entries are self-reported historical records stored locally in this browser.
              They are not employer-verified or real-time clock captures.
            </p>

            {errors.length > 0 && (
              <div className="form-error" role="alert">
                <AlertTriangle aria-hidden="true" />
                <div>
                  {errors.map((err) => (
                    <p key={err}>{err}</p>
                  ))}
                </div>
              </div>
            )}

            <div className="dialog-choice-actions">
              <Button variant="secondary" onClick={() => setStep('form')} disabled={saving}>
                <ArrowLeft aria-hidden="true" /> Back to Edit
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {editingSession ? (
                  <Save aria-hidden="true" />
                ) : (
                  <CheckCircle2 aria-hidden="true" />
                )}
                {saving ? 'Saving...' : 'Save Attendance'}
              </Button>
            </div>
          </>
        )}
      </div>
    </DialogShell>
  )
}
