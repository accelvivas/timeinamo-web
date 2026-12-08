import { AlertTriangle, CheckCircle2, Clock3 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import {
  recoverUnfinishedSession,
  SessionRecoveryError,
} from '../../services/attendanceService'
import type { AttendanceSession, EntityId } from '../../types/domain'
import { formatDurationHuman } from '../../utils/attendanceCorrection'
import {
  formatInstant,
  formatInstantToLocalInput,
  parseInstant,
  zonedLocalInputToUtcIso,
} from '../../utils/dateTime'
import { selectSessionDurations } from '../../utils/sessionDuration'

interface SessionRecoveryDialogProps {
  open: boolean
  session: AttendanceSession | null
  profileId: EntityId
  profileName: string
  timezone: string
  defaultBreakMinutes: number
  timeFormat?: '12-hour' | '24-hour'
  onClose: () => void
  onRecovered: (session: AttendanceSession) => void
}

export function SessionRecoveryDialog({
  open,
  session,
  profileId,
  profileName,
  timezone,
  defaultBreakMinutes,
  timeFormat,
  onClose,
  onRecovered,
}: SessionRecoveryDialogProps) {
  const [timeOutLocal, setTimeOutLocal] = useState('')
  const [breakMinutesInput, setBreakMinutesInput] = useState(String(defaultBreakMinutes))
  const [reason, setReason] = useState('Recovered missed Time Out after session remained active.')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const saveLockRef = useRef(false)
  const clientRequestIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!open || !session) return
    setTimeOutLocal(formatInstantToLocalInput(new Date().toISOString(), timezone))
    setBreakMinutesInput(
      String(
        session.breakDeductionMode === 'configured' ? session.breakMinutes : defaultBreakMinutes,
      ),
    )
    setReason('Recovered missed Time Out after session remained active.')
    setError(null)
    clientRequestIdRef.current = crypto.randomUUID()
  }, [open, session, timezone, defaultBreakMinutes])

  const preview = useMemo(() => {
    if (!session) return null
    const timeOutIso = zonedLocalInputToUtcIso(timeOutLocal, timezone)
    const timeOutMs = timeOutIso ? parseInstant(timeOutIso) : null
    const timeInMs = parseInstant(session.timeIn)
    const breakMins = breakMinutesInput.trim() === '' ? Number.NaN : Number(breakMinutesInput)
    if (
      !timeOutIso ||
      timeOutMs === null ||
      timeInMs === null ||
      timeOutMs <= timeInMs ||
      !Number.isInteger(breakMins) ||
      breakMins < 0
    ) {
      return null
    }
    const candidate: AttendanceSession = {
      ...session,
      timeOut: timeOutIso,
      breakMinutes: breakMins,
      breakDeductionMode: 'configured',
      status: 'completed',
    }
    const durations = selectSessionDurations(candidate, [])
    if (durations.hasInvalidTimestamps || breakMins * 60_000 > durations.grossMilliseconds) {
      return null
    }
    return { timeOutIso, durations }
  }, [session, timeOutLocal, timezone, breakMinutesInput])

  const handleConfirmRecovery = async () => {
    if (!session || saveLockRef.current || saving) return
    const timeOutIso = zonedLocalInputToUtcIso(timeOutLocal, timezone)
    if (!timeOutIso) {
      setError('Enter a valid Time Out date and time in your configured time zone.')
      return
    }
    const breakMinutes = Number(breakMinutesInput)
    saveLockRef.current = true
    setSaving(true)
    setError(null)
    try {
      const result = await recoverUnfinishedSession({
        sessionId: session.id,
        profileId,
        timeOutIso,
        breakMinutes,
        reason,
        actorLabel: `Local user (${profileName}) on this browser`,
        timezone,
        clientRequestId: clientRequestIdRef.current ?? crypto.randomUUID(),
        timeFormat,
      })
      onRecovered(result.session)
    } catch (err) {
      setError(
        err instanceof SessionRecoveryError
          ? err.message
          : 'Could not save the recovered session. Your active session remains unchanged.',
      )
    } finally {
      saveLockRef.current = false
      setSaving(false)
    }
  }

  return (
    <DialogShell
      open={open && session !== null}
      size="wide"
      title="Review unfinished work session"
      description="Your original Time In is preserved. Enter the actual Time Out and unpaid break if you forgot to time out, or cancel to keep tracking."
      disableClose={saving}
      onClose={() => {
        if (!saving) onClose()
      }}
    >
      {session && (
        <div className="manual-dialog">
          <div className="journal-delete-preview">
            <strong>
              <Clock3 aria-hidden="true" style={{ display: 'inline', width: 15, height: 15, marginRight: 6 }} />
              Original Time In (preserved): {formatInstant(session.timeIn, timezone, timeFormat)}
            </strong>
            <span>Captured automatically · Work date {session.workDate}</span>
          </div>

          <div className="manual-form-grid">
            <div className="field">
              <label htmlFor="recovery-time-out">Actual Time Out ({timezone})</label>
              <input
                id="recovery-time-out"
                type="datetime-local"
                value={timeOutLocal}
                onChange={(event) => setTimeOutLocal(event.target.value)}
              />
              <p className="field__support">
                We never assume your scheduled shift end automatically.
              </p>
            </div>

            <div className="field">
              <label htmlFor="recovery-break-minutes">Unpaid break (minutes)</label>
              <input
                id="recovery-break-minutes"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={breakMinutesInput}
                onChange={(event) => setBreakMinutesInput(event.target.value)}
              />
              <p className="field__support">Subtracted once from total elapsed duration.</p>
            </div>
          </div>

          {preview && (
            <dl className="detail-metrics" aria-label="Recovered session preview">
              <div>
                <dt>Total elapsed</dt>
                <dd>{formatDurationHuman(preview.durations.grossMilliseconds)}</dd>
              </div>
              <div>
                <dt>Unpaid break</dt>
                <dd>{formatDurationHuman(preview.durations.unpaidBreakMilliseconds)}</dd>
              </div>
              <div>
                <dt>Credited hours</dt>
                <dd>{formatDurationHuman(preview.durations.creditedMilliseconds)}</dd>
              </div>
            </dl>
          )}

          <div className="field field--full">
            <label htmlFor="recovery-reason">Recovery reason (recorded in audit history)</label>
            <input
              id="recovery-reason"
              type="text"
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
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
              Keep Session Active
            </Button>
            <Button onClick={handleConfirmRecovery} disabled={saving}>
              <CheckCircle2 aria-hidden="true" />
              {saving ? 'Saving...' : 'Confirm & Save Recovery'}
            </Button>
          </div>
        </div>
      )}
    </DialogShell>
  )
}
