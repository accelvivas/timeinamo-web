import { AlertTriangle, Coffee, LogIn, LogOut, ShieldAlert, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui/Button'
import { DialogShell } from '../components/ui/DialogShell'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'
import { StatusIndicator } from '../components/ui/StatusIndicator'
import { database } from '../database/database'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import { usePersistentElapsedClock } from '../hooks/usePersistentElapsedClock'
import { getActiveSession, timeIn, timeOut } from '../services/attendanceService'
import {
  BreakOperationError,
  endBreak,
  markSessionReviewed,
  resolveIncompleteBreaksAtTimeOut,
  startBreak,
} from '../services/breakService'
import type { AttendanceSession, BreakDeductionMode, BreakEvent } from '../types/domain'
import { formatElapsedDuration } from '../utils/attendanceDuration'
import { formatInstant, getLocalDateKey } from '../utils/dateTime'
import { selectSessionDurations, UNUSUAL_SESSION_THRESHOLD_MS } from '../utils/sessionDuration'

export function AttendancePage() {
  const attendance = useDexieLiveQuery(async () => {
    const profile = await database.profiles.orderBy('createdAt').first()
    if (!profile) return undefined
    const settings = await database.workSettings.where('profileId').equals(profile.id).first()
    const activeSession = await getActiveSession(profile.id)
    const latestSession = await database.attendanceSessions.where('profileId').equals(profile.id).reverse().sortBy('timeIn').then((rows) => rows[0])
    const relevantSession = activeSession ?? latestSession
    const breakEvents = relevantSession
      ? await database.breakEvents.where('attendanceSessionId').equals(relevantSession.id).sortBy('startTime')
      : []
    return { profile, settings, activeSession, latestSession, relevantSession, breakEvents }
  }, [])
  const activeSession = attendance.status === 'ready' ? attendance.value?.activeSession : undefined
  const now = usePersistentElapsedClock(activeSession)
  const [action, setAction] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deductionMode, setDeductionMode] = useState<BreakDeductionMode>('tracked')
  const [timeOutDecisionAt, setTimeOutDecisionAt] = useState<number | null>(null)
  const [reviewOpen, setReviewOpen] = useState(false)

  if (attendance.status === 'loading') return <LoadingAttendance />
  if (attendance.status === 'error' || !attendance.value?.settings) return <UnavailableAttendance />

  const { profile, settings, relevantSession, breakEvents } = attendance.value
  const openBreak = breakEvents.find((event) => event.status === 'open')
  const durations = relevantSession ? selectSessionDurations(relevantSession, breakEvents, now) : undefined
  const reviewReasons = relevantSession
    ? getReviewReasons(relevantSession, breakEvents, durations?.grossMilliseconds ?? 0, settings.timezone)
    : []
  const needsReview = Boolean(reviewReasons.length && !relevantSession?.reviewedAt)

  const runAction = async (name: string, operation: () => Promise<unknown>, failureMessage: string) => {
    setAction(name)
    setActionError(null)
    try {
      await operation()
    } catch (error) {
      console.error(failureMessage, error)
      setActionError(error instanceof BreakOperationError ? error.message : failureMessage)
    } finally {
      setAction(null)
    }
  }

  const handleTimeIn = () => runAction('time-in', () => timeIn({
    profileId: profile.id,
    timezone: settings.timezone,
    capturedAt: Date.now(),
    breakDeductionMode: deductionMode,
    configuredBreakMinutes: settings.defaultBreakMinutes,
  }), 'Time In could not be saved to this browser. No session was started.')

  const handleTimeOut = async () => {
    const capturedAt = Date.now()
    setAction('time-out')
    setActionError(null)
    try {
      const result = await timeOut({ profileId: profile.id, capturedAt })
      if (result.requiresBreakResolution) setTimeOutDecisionAt(capturedAt)
    } catch (error) {
      console.error('Unable to save Time Out.', error)
      setActionError('Time Out could not be saved. The current session remains open.')
    } finally {
      setAction(null)
    }
  }

  const completeTimeOutDecision = async (resolution: 'end-at-time-out' | 'review') => {
    if (timeOutDecisionAt === null) return
    await runAction('time-out-decision', () => timeOut({
      profileId: profile.id,
      capturedAt: timeOutDecisionAt,
      openBreakResolution: resolution,
    }), 'Time Out could not be saved. The session and break remain open.')
    setTimeOutDecisionAt(null)
  }

  const resolveReview = async () => {
    if (!relevantSession) return
    await runAction('resolve-review', async () => {
      await resolveIncompleteBreaksAtTimeOut(relevantSession.id)
      await markSessionReviewed(relevantSession.id)
    }, 'The review resolution could not be saved.')
    setReviewOpen(false)
  }

  return (
    <div className="page-stack">
      <PageSectionHeader
        eyebrow="Personal timekeeping"
        title="Attendance"
        description="Session and break durations are reconstructed from timestamps stored in this browser."
      />

      <section className="attendance-control" aria-labelledby="attendance-control-title">
        <div className="attendance-control__header">
          <div>
            <p className="attendance-control__label">Current session</p>
            <h2 id="attendance-control-title">{activeSession ? openBreak ? 'Break in progress' : 'Time In recorded' : 'Ready to begin'}</h2>
          </div>
          <StatusIndicator
            tone={activeSession ? 'success' : 'neutral'}
            label={openBreak ? 'On break' : activeSession ? 'Session active' : 'Not timed in'}
          />
        </div>

        {activeSession && durations ? (
          <ActiveSessionSummary
            session={activeSession}
            breaks={breakEvents}
            openBreak={openBreak}
            timezone={settings.timezone}
            durations={durations}
            now={now}
          />
        ) : (
          <IdleAttendance
            profileName={profile.fullName}
            mode={deductionMode}
            configuredMinutes={settings.defaultBreakMinutes}
            onModeChange={setDeductionMode}
          />
        )}

        {needsReview && (
          <div className="review-prompt" role="status">
            <ShieldAlert aria-hidden="true" />
            <div><strong>Session review recommended</strong><p>{reviewReasons.join(' ')}</p></div>
            <Button variant="secondary" onClick={() => setReviewOpen(true)}>Review session</Button>
          </div>
        )}
        {actionError && <p className="attendance-error" role="alert">{actionError}</p>}

        <div className="attendance-control__footer">
          <span><WifiOff aria-hidden="true" /> Works without an internet connection</span>
          <div className="attendance-actions">
            {activeSession && (activeSession.breakDeductionMode ?? 'tracked') === 'tracked' && (
              openBreak ? (
                <Button variant="secondary" onClick={() => runAction('break', () => endBreak(activeSession.id), 'The break could not be ended.')} disabled={action !== null}>
                  <Coffee aria-hidden="true" /> {action === 'break' ? 'Saving...' : 'End Break'}
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => runAction('break', () => startBreak(activeSession.id), 'The break could not be started.')} disabled={action !== null}>
                  <Coffee aria-hidden="true" /> {action === 'break' ? 'Saving...' : 'Start Break'}
                </Button>
              )
            )}
            {activeSession ? (
              <Button variant="secondary" onClick={handleTimeOut} disabled={action !== null}>
                <LogOut aria-hidden="true" /> {action === 'time-out' ? 'Saving...' : 'Time Out'}
              </Button>
            ) : (
              <Button onClick={handleTimeIn} disabled={action !== null}>
                <LogIn aria-hidden="true" /> {action === 'time-in' ? 'Saving...' : 'Time In'}
              </Button>
            )}
          </div>
        </div>
      </section>

      <p className="attendance-disclaimer">Credited work = gross elapsed time − one unpaid-break source. Tracked breaks and configured deductions are never combined.</p>

      <DialogShell
        open={timeOutDecisionAt !== null}
        title="A break is still open"
        description="Choose how to handle the open break. It will never be discarded silently."
        onClose={() => setTimeOutDecisionAt(null)}
      >
        <div className="dialog-choice-actions">
          <Button variant="quiet" onClick={() => setTimeOutDecisionAt(null)}>Cancel</Button>
          <Button variant="secondary" onClick={() => completeTimeOutDecision('review')} disabled={action !== null}>Time Out and review</Button>
          <Button onClick={() => completeTimeOutDecision('end-at-time-out')} disabled={action !== null}>End break at Time Out</Button>
        </div>
      </DialogShell>

      {relevantSession && (
        <DialogShell
          open={reviewOpen}
          title="Review session"
          description={reviewReasons.join(' ') || 'Review the recorded session before acknowledging it.'}
          onClose={() => setReviewOpen(false)}
        >
          <div className="review-dialog-content">
            <p>No history will be deleted. Incomplete breaks will use the recorded Time Out as their end; other warnings remain attached for future correction.</p>
            <div className="dialog-choice-actions">
              <Button variant="quiet" onClick={() => setReviewOpen(false)}>Cancel</Button>
              <Button onClick={resolveReview} disabled={action !== null}>{action === 'resolve-review' ? 'Saving...' : 'Resolve and acknowledge'}</Button>
            </div>
          </div>
        </DialogShell>
      )}
    </div>
  )
}

function ActiveSessionSummary({ session, breaks, openBreak, timezone, durations, now }: {
  session: AttendanceSession
  breaks: BreakEvent[]
  openBreak?: BreakEvent
  timezone: string
  durations: ReturnType<typeof selectSessionDurations>
  now: number
}) {
  const openBreakDuration = openBreak
    ? Math.max(0, now - (Date.parse(openBreak.startTime) || now))
    : 0
  return (
    <div className="active-session">
      <div className="elapsed-clock" aria-label={`Credited work ${formatElapsedDuration(durations.creditedMilliseconds)}`}>
        <span>{formatElapsedDuration(durations.creditedMilliseconds)}</span>
        <small>credited</small>
      </div>
      <dl className="duration-breakdown">
        <div><dt>Gross elapsed</dt><dd>{formatElapsedDuration(durations.grossMilliseconds)}</dd></div>
        <div><dt>{session.breakDeductionMode === 'configured' ? 'Configured deduction' : 'Actual break time'}</dt><dd>− {formatElapsedDuration(durations.unpaidBreakMilliseconds)}</dd></div>
        {openBreak && <div><dt>Current break</dt><dd>{formatElapsedDuration(openBreakDuration)}</dd></div>}
      </dl>
      <dl className="session-summary">
        <div><dt>Time In</dt><dd>{formatInstant(session.timeIn, timezone)}</dd></div>
        <div><dt>Work date</dt><dd>{session.workDate}</dd></div>
        <div><dt>Break method</dt><dd>{session.breakDeductionMode === 'configured' ? `${session.breakMinutes} configured minutes` : `${breaks.length} tracked break${breaks.length === 1 ? '' : 's'}`}</dd></div>
      </dl>
    </div>
  )
}

function IdleAttendance({ profileName, mode, configuredMinutes, onModeChange }: {
  profileName: string
  mode: BreakDeductionMode
  configuredMinutes: number
  onModeChange: (mode: BreakDeductionMode) => void
}) {
  return (
    <div className="attendance-idle">
      <p>No open session exists for {profileName}. Choose one unpaid-break method for the next session.</p>
      <div className="deduction-choice" role="radiogroup" aria-label="Break deduction method">
        <label><input type="radio" checked={mode === 'tracked'} onChange={() => onModeChange('tracked')} /><span><strong>Track actual breaks</strong><small>Use Start Break and End Break timestamps.</small></span></label>
        <label><input type="radio" checked={mode === 'configured'} onChange={() => onModeChange('configured')} /><span><strong>Use configured deduction</strong><small>Deduct {configuredMinutes} minutes once; break controls are disabled.</small></span></label>
      </div>
    </div>
  )
}

function getReviewReasons(session: AttendanceSession, breaks: BreakEvent[], grossMilliseconds: number, timezone: string) {
  const reasons: string[] = []
  const today = getLocalDateKey(Date.now(), timezone)
  if (session.status === 'in-progress' && session.workDate !== today) reasons.push('This session continued past its local work date.')
  if (grossMilliseconds > UNUSUAL_SESSION_THRESHOLD_MS) reasons.push('The recorded duration exceeds 16 hours.')
  if (session.reviewFlags?.length) reasons.push('A wall-clock or timestamp discontinuity was detected.')
  if (breaks.some((event) => !event.endTime || event.reviewFlags?.length)) reasons.push('One or more breaks have incomplete or unusual timestamps.')
  return reasons
}

function LoadingAttendance() {
  return <section className="loading-state" role="status"><span className="loading-state__bar" aria-hidden="true" /><span>Loading attendance...</span></section>
}

function UnavailableAttendance() {
  return <section className="boundary-state" role="alert"><AlertTriangle aria-hidden="true" /><h1>Attendance is unavailable</h1><p>Your local profile or work settings could not be read. No attendance data was changed.</p></section>
}
