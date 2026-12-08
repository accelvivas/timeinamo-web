import { AlertTriangle, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import { useDexieLiveQuery } from '../../hooks/useDexieLiveQuery'
import {
  applyAttendanceCorrection,
  AttendanceCorrectionError,
  getAttendanceSessionDetail,
} from '../../services/attendanceHistoryService'
import type { BreakDeductionMode, EntityId } from '../../types/domain'
import {
  formatDurationHuman,
  MAX_CORRECTION_REASON_LENGTH,
  validateCorrectionProposal,
  type ValidatedCorrectionPlan,
} from '../../utils/attendanceCorrection'
import {
  formatDateKey,
  formatInstant,
  formatInstantToLocalInput,
  zonedLocalInputToUtcIso,
} from '../../utils/dateTime'

interface EditableBreakRow {
  id: string
  startLocal: string
  endLocal: string
}

interface SessionCorrectionDialogProps {
  sessionId: EntityId | null
  profileName: string
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
  onClose: () => void
  onCorrected: (sessionId: EntityId) => void
}

export function SessionCorrectionDialog({
  sessionId,
  profileName,
  timezone,
  timeFormat,
  onClose,
  onCorrected,
}: SessionCorrectionDialogProps) {
  const detailQuery = useDexieLiveQuery(
    async () => (sessionId ? getAttendanceSessionDetail(sessionId, timezone) : null),
    [sessionId, timezone],
  )
  const detail = detailQuery.status === 'ready' ? detailQuery.value : null

  const [step, setStep] = useState<'edit' | 'confirm'>('edit')
  const [initializedFor, setInitializedFor] = useState<string | null>(null)
  const [timeInLocal, setTimeInLocal] = useState('')
  const [timeOutLocal, setTimeOutLocal] = useState('')
  const [breakMode, setBreakMode] = useState<BreakDeductionMode>('tracked')
  const [breakMinutesInput, setBreakMinutesInput] = useState('0')
  const [breakRows, setBreakRows] = useState<EditableBreakRow[]>([])
  const [reason, setReason] = useState('')
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const [validatedPlan, setValidatedPlan] = useState<ValidatedCorrectionPlan | null>(null)
  const [clientRequestId, setClientRequestId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!sessionId) {
      setInitializedFor(null)
      setStep('edit')
      setValidationErrors([])
      setValidatedPlan(null)
      setClientRequestId(null)
      setSubmitError(null)
      return
    }
    if (!detail || initializedFor === sessionId) return

    setTimeInLocal(formatInstantToLocalInput(detail.session.timeIn, timezone))
    setTimeOutLocal(
      detail.session.timeOut ? formatInstantToLocalInput(detail.session.timeOut, timezone) : '',
    )
    setBreakMode(detail.session.breakDeductionMode ?? 'tracked')
    setBreakMinutesInput(String(detail.session.breakMinutes ?? 0))
    setBreakRows(
      detail.breaks.map((event) => ({
        id: event.id,
        startLocal: formatInstantToLocalInput(event.startTime, timezone),
        endLocal: event.endTime ? formatInstantToLocalInput(event.endTime, timezone) : '',
      })),
    )
    setReason('')
    setStep('edit')
    setValidationErrors([])
    setValidatedPlan(null)
    setClientRequestId(null)
    setSubmitError(null)
    setInitializedFor(sessionId)
  }, [sessionId, detail, timezone, initializedFor])

  const actorLabel = useMemo(
    () => `Local user (${profileName}) on this browser`,
    [profileName],
  )

  const buildProposal = () => {
    const timeInIso = zonedLocalInputToUtcIso(timeInLocal, timezone) ?? ''
    const timeOutIso = timeOutLocal.trim()
      ? zonedLocalInputToUtcIso(timeOutLocal, timezone) ?? 'INVALID'
      : undefined
    const parsedBreakMinutes =
      breakMinutesInput.trim() === '' ? Number.NaN : Number(breakMinutesInput)

    const breaks = breakRows.map((row) => {
      const startIso = zonedLocalInputToUtcIso(row.startLocal, timezone) ?? ''
      const endIso = row.endLocal.trim()
        ? zonedLocalInputToUtcIso(row.endLocal, timezone) ?? 'INVALID'
        : undefined
      return {
        id: row.id,
        startTime: startIso,
        ...(endIso ? { endTime: endIso } : {}),
        status: endIso ? ('closed' as const) : ('open' as const),
      }
    })

    return {
      timeIn: timeInIso,
      ...(timeOutIso ? { timeOut: timeOutIso } : {}),
      breakMinutes: parsedBreakMinutes,
      breakDeductionMode: breakMode,
      breaks,
      reason,
      timezone,
    }
  }

  const handleReviewChanges = () => {
    if (!detail) return
    setSubmitError(null)
    const proposal = buildProposal()
    const result = validateCorrectionProposal(detail.session, detail.breaks, proposal)
    if (!result.valid) {
      setValidationErrors(result.errors)
      setValidatedPlan(null)
      return
    }
    setValidationErrors([])
    setValidatedPlan(result)
    setClientRequestId(crypto.randomUUID())
    setStep('confirm')
  }

  const handleConfirmCorrection = async () => {
    if (!detail || !validatedPlan || submitting) return
    setSubmitting(true)
    setSubmitError(null)
    try {
      const proposal = buildProposal()
      await applyAttendanceCorrection({
        sessionId: detail.session.id,
        proposal,
        actorLabel,
        clientRequestId: clientRequestId ?? crypto.randomUUID(),
      })
      onCorrected(detail.session.id)
    } catch (error) {
      if (error instanceof AttendanceCorrectionError) {
        setSubmitError(error.message)
        if (error.validationErrors.length > 0) {
          setValidationErrors(error.validationErrors)
          setStep('edit')
        }
      } else {
        setSubmitError('The correction could not be saved to this browser. No data was modified.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const addBreakRow = () => {
    setBreakRows((rows) => [
      ...rows,
      {
        id: crypto.randomUUID(),
        startLocal: timeInLocal,
        endLocal: timeOutLocal || timeInLocal,
      },
    ])
  }

  const updateBreakRow = (id: string, field: 'startLocal' | 'endLocal', value: string) => {
    setBreakRows((rows) => rows.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
  }

  const removeBreakRow = (id: string) => {
    setBreakRows((rows) => rows.filter((row) => row.id !== id))
  }

  return (
    <DialogShell
      open={sessionId !== null}
      size="wide"
      title={step === 'edit' ? 'Correct attendance session' : 'Confirm attendance correction'}
      description={
        step === 'edit'
          ? `Edit timestamps in ${timezone}. A reason is required and previous values will be preserved in the local correction log.`
          : 'Review original and proposed values carefully before saving this correction.'
      }
      onClose={() => {
        if (!submitting) onClose()
      }}
    >
      <div className="correction-dialog">
        {detailQuery.status === 'loading' && (
          <p className="detail-dialog__muted">Loading session...</p>
        )}

        {detailQuery.status === 'ready' && !detail && (
          <p className="detail-dialog__muted">Session not found.</p>
        )}

        {detail && step === 'edit' && (
          <>
            <div className="correction-form-grid">
              <div className="field">
                <label htmlFor="correction-time-in">Time In ({timezone})</label>
                <input
                  id="correction-time-in"
                  type="datetime-local"
                  value={timeInLocal}
                  onChange={(event) => setTimeInLocal(event.target.value)}
                />
                <p className="field__support">
                  Local work date updates automatically from Time In.
                </p>
              </div>

              <div className="field">
                <label htmlFor="correction-time-out">
                  Time Out ({timezone}){detail.session.status === 'in-progress' ? ' (optional)' : ''}
                </label>
                <input
                  id="correction-time-out"
                  type="datetime-local"
                  value={timeOutLocal}
                  onChange={(event) => setTimeOutLocal(event.target.value)}
                />
                <p className="field__support">
                  {detail.session.status === 'in-progress'
                    ? 'Leave blank to keep this session open without inventing an end time.'
                    : 'Supports overnight shifts when Time Out falls on the next local date.'}
                </p>
              </div>
            </div>

            <div className="correction-breaks-panel">
              <div className="correction-breaks-panel__header">
                <span className="field-group__label">Unpaid break source</span>
                <div className="correction-mode-toggle" role="radiogroup" aria-label="Break source">
                  <label>
                    <input
                      type="radio"
                      name="correction-break-mode"
                      checked={breakMode === 'tracked'}
                      onChange={() => setBreakMode('tracked')}
                    />
                    <span>Tracked breaks</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="correction-break-mode"
                      checked={breakMode === 'configured'}
                      onChange={() => setBreakMode('configured')}
                    />
                    <span>Configured minutes</span>
                  </label>
                </div>
              </div>

              {breakMode === 'configured' ? (
                <div className="field">
                  <label htmlFor="correction-break-minutes">Configured break minutes</label>
                  <input
                    id="correction-break-minutes"
                    type="number"
                    min={0}
                    step={1}
                    value={breakMinutesInput}
                    onChange={(event) => setBreakMinutesInput(event.target.value)}
                  />
                  <p className="field__support">
                    Whole minutes deducted once from gross duration. Cannot exceed session duration.
                  </p>
                </div>
              ) : (
                <div className="correction-break-rows">
                  {breakRows.length === 0 ? (
                    <p className="detail-dialog__muted">
                      No tracked breaks recorded for this session.
                    </p>
                  ) : (
                    breakRows.map((row, index) => (
                      <div key={row.id} className="correction-break-row">
                        <div className="field">
                          <label htmlFor={`break-start-${row.id}`}>Break {index + 1} start</label>
                          <input
                            id={`break-start-${row.id}`}
                            type="datetime-local"
                            value={row.startLocal}
                            onChange={(event) =>
                              updateBreakRow(row.id, 'startLocal', event.target.value)
                            }
                          />
                        </div>
                        <div className="field">
                          <label htmlFor={`break-end-${row.id}`}>Break {index + 1} end</label>
                          <input
                            id={`break-end-${row.id}`}
                            type="datetime-local"
                            value={row.endLocal}
                            onChange={(event) =>
                              updateBreakRow(row.id, 'endLocal', event.target.value)
                            }
                          />
                        </div>
                        <Button
                          variant="quiet"
                          onClick={() => removeBreakRow(row.id)}
                          aria-label={`Remove break ${index + 1}`}
                        >
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </div>
                    ))
                  )}
                  <Button variant="secondary" onClick={addBreakRow}>
                    <Plus aria-hidden="true" /> Add break
                  </Button>
                </div>
              )}
            </div>

            <div className="field field--full">
              <label htmlFor="correction-reason">Reason for correction (required)</label>
              <textarea
                id="correction-reason"
                rows={3}
                maxLength={MAX_CORRECTION_REASON_LENGTH}
                placeholder="Explain why this record is being corrected (e.g., forgot to Time Out before leaving)."
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <p className="field__support">
                {reason.trim().length}/{MAX_CORRECTION_REASON_LENGTH} characters. Saved permanently in
                this session&apos;s local correction history.
              </p>
            </div>

            {validationErrors.length > 0 && (
              <div className="form-error" role="alert">
                <AlertTriangle aria-hidden="true" />
                <div>
                  {validationErrors.map((error) => (
                    <p key={error}>{error}</p>
                  ))}
                </div>
              </div>
            )}

            <div className="dialog-choice-actions">
              <Button variant="quiet" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={handleReviewChanges}>Review changes</Button>
            </div>
          </>
        )}

        {detail && step === 'confirm' && validatedPlan && (
          <>
            <div className="correction-compare" aria-label="Original versus proposed values">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Field</th>
                    <th scope="col">Original</th>
                    <th scope="col">Proposed</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Work date</th>
                    <td>{formatDateKey(validatedPlan.previousValues.workDate ?? detail.session.workDate)}</td>
                    <td>{formatDateKey(validatedPlan.updatedValues.workDate ?? detail.session.workDate)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Time In</th>
                    <td>{formatInstant(validatedPlan.previousValues.timeIn ?? detail.session.timeIn, timezone, timeFormat)}</td>
                    <td>{formatInstant(validatedPlan.updatedValues.timeIn ?? detail.session.timeIn, timezone, timeFormat)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Time Out</th>
                    <td>
                      {validatedPlan.previousValues.timeOut
                        ? formatInstant(validatedPlan.previousValues.timeOut, timezone, timeFormat)
                        : 'In progress (not recorded)'}
                    </td>
                    <td>
                      {validatedPlan.updatedValues.timeOut
                        ? formatInstant(validatedPlan.updatedValues.timeOut, timezone, timeFormat)
                        : 'In progress (not recorded)'}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Unpaid break</th>
                    <td>
                      {formatDurationHuman(validatedPlan.previousValues.unpaidBreakMilliseconds ?? 0)}
                    </td>
                    <td>
                      {formatDurationHuman(validatedPlan.updatedValues.unpaidBreakMilliseconds ?? 0)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Credited time</th>
                    <td>
                      {formatDurationHuman(validatedPlan.previousValues.creditedMilliseconds ?? 0)}
                    </td>
                    <td>
                      <strong>
                        {formatDurationHuman(validatedPlan.updatedValues.creditedMilliseconds ?? 0)}
                      </strong>
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Status</th>
                    <td>{validatedPlan.previousValues.status === 'completed' ? 'Completed' : 'In progress'}</td>
                    <td>{validatedPlan.updatedValues.status === 'completed' ? 'Completed' : 'In progress'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="correction-confirm-meta">
              <p>
                <strong>Reason:</strong> {reason.trim()}
              </p>
              <p>
                <strong>Recorded by:</strong> {actorLabel}
              </p>
            </div>

            <p className="audit-limitation-note">
              Confirming updates this session and appends an audit entry atomically in your browser
              database. Local storage is user-controlled and supports transparent personal tracking,
              not employer-verified or tamper-proof compliance.
            </p>

            {submitError && (
              <div className="form-error" role="alert">
                <AlertTriangle aria-hidden="true" />
                <p>{submitError}</p>
              </div>
            )}

            <div className="dialog-choice-actions">
              <Button variant="quiet" onClick={() => setStep('edit')} disabled={submitting}>
                Back to edit
              </Button>
              <Button onClick={handleConfirmCorrection} disabled={submitting}>
                {submitting ? 'Saving correction...' : 'Confirm correction'}
              </Button>
            </div>
          </>
        )}
      </div>
    </DialogShell>
  )
}
