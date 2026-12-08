import { ArrowRight, BookOpenText, CalendarDays, CheckCircle2, Clock3, LogIn, LogOut } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { TimeOutConfirmDialog } from '../components/attendance/TimeOutConfirmDialog'
import { DashboardEmptyState } from '../components/dashboard/DashboardEmptyState'
import { LiveSessionClock } from '../components/dashboard/LiveSessionClock'
import { Button } from '../components/ui/Button'
import { ProfileAvatar } from '../components/ui/ProfileAvatar'
import { StatusIndicator } from '../components/ui/StatusIndicator'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import { getDashboardData, type DashboardActivity } from '../services/dashboardService'
import { timeIn, timeOut } from '../services/attendanceService'
import type { BreakDeductionMode } from '../types/domain'
import { formatDurationHuman } from '../utils/attendanceCorrection'
import { formatInstant } from '../utils/dateTime'
import { roundToSummaryMinutes, selectSessionDurations } from '../utils/sessionDuration'

export function DashboardPage() {
  const dashboard = useDexieLiveQuery(getDashboardData, [])
  const navigate = useNavigate()
  const [deductionMode, setDeductionMode] = useState<BreakDeductionMode>('tracked')
  const [actionPending, setActionPending] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const [timeOutConfirmOpen, setTimeOutConfirmOpen] = useState(false)
  const [timeOutConfirmError, setTimeOutConfirmError] = useState<string | null>(null)
  const timeOutLockRef = useRef(false)

  if (dashboard.status === 'loading') {
    return <section className="loading-state" role="status"><span className="loading-state__bar" aria-hidden="true" /><span>Loading your workspace...</span></section>
  }
  if (dashboard.status === 'error' || !dashboard.value) {
    return <section className="boundary-state" role="alert"><h1>Home is unavailable</h1><p>Your local profile or attendance records could not be read. No data was changed.</p></section>
  }

  const data = dashboard.value
  const activeBreak = data.activeBreakEvents.find((event) => event.status === 'open')
  const state = activeBreak ? 'break' : data.activeSession ? 'active' : data.completedToday ? 'completed' : 'idle'
  const requiredMilliseconds = Math.max(0, data.settings.requiredHours) * 60 * 60 * 1000
  const progressPercent = requiredMilliseconds > 0
    ? Math.min(100, (data.totalCreditedMilliseconds / requiredMilliseconds) * 100)
    : 0

  const handlePrimaryAction = async () => {
    if (activeBreak) {
      navigate('/attendance')
      return
    }
    if (data.activeSession) {
      setActionError(null)
      setActionSuccess(null)
      setTimeOutConfirmError(null)
      setTimeOutConfirmOpen(true)
      return
    }
    setActionPending(true)
    setActionError(null)
    setActionSuccess(null)
    try {
      await timeIn({
        profileId: data.profile.id,
        timezone: data.settings.timezone,
        capturedAt: Date.now(),
        breakDeductionMode: deductionMode,
        configuredBreakMinutes: data.settings.defaultBreakMinutes,
      })
    } catch (error) {
      console.error('Dashboard attendance action failed.', error)
      setActionError('The attendance change could not be saved. Your existing records were not changed.')
    } finally {
      setActionPending(false)
    }
  }

  const handleConfirmTimeOut = async () => {
    if (timeOutLockRef.current || actionPending) return
    timeOutLockRef.current = true
    const confirmedAt = Date.now()
    setActionPending(true)
    setActionError(null)
    setTimeOutConfirmError(null)
    try {
      const result = await timeOut({ profileId: data.profile.id, capturedAt: confirmedAt })
      if (result.requiresBreakResolution) {
        setTimeOutConfirmOpen(false)
        navigate('/attendance')
      } else if (result.completed && result.session) {
        setTimeOutConfirmOpen(false)
        const finalDurations = selectSessionDurations(
          result.session,
          data.activeBreakEvents,
          confirmedAt,
        )
        setActionSuccess(
          `Work session ended. Saved ${formatDurationHuman(finalDurations.creditedMilliseconds)} credited working hours.`,
        )
      } else {
        setTimeOutConfirmOpen(false)
      }
    } catch (error) {
      console.error('Dashboard Time Out failed.', error)
      setTimeOutConfirmError(
        'Time Out could not be saved. Your session is still active—please try again.',
      )
    } finally {
      timeOutLockRef.current = false
      setActionPending(false)
    }
  }

  return (
    <div className="dashboard-page">
      <header className="dashboard-heading">
        <div className="dashboard-heading__identity">
          <Link
            to="/settings#profile-section"
            className="dashboard-avatar-link"
            aria-label="Manage profile picture in Settings"
          >
            <ProfileAvatar
              fullName={data.profile.fullName}
              avatarDataUrl={data.profile.avatarDataUrl}
              size="dashboard"
              decorative
            />
          </Link>
          <div>
            <p className="eyebrow">{formatWorkday(Date.now(), data.settings.timezone)}</p>
            <h1>
              {getGreeting(Date.now(), data.settings.timezone)}
              {data.hideSensitiveProfile ? '' : `, ${getFirstName(data.profile.fullName)}`}
            </h1>
            <p>Your local work record is ready on this device.</p>
          </div>
        </div>
        <StatusIndicator
          tone={state === 'active' || state === 'break' ? 'success' : 'neutral'}
          label={state === 'break' ? 'On break' : state === 'active' ? 'Session active' : state === 'completed' ? 'Work completed today' : 'Not timed in'}
        />
      </header>

      <div className="dashboard-layout">
        <div className="dashboard-primary">
          <section className={`workday-panel workday-panel--${state}`} aria-labelledby="workday-title">
            <div className="workday-panel__context">
              <div>
                <p className="workday-panel__label">{state === 'break' ? 'Break status' : state === 'active' ? 'Current session' : 'Workday status'}</p>
                <h2 id="workday-title">{state === 'break' ? 'Break in progress' : state === 'active' ? 'You are timed in' : state === 'completed' ? 'Today’s session is complete' : 'Ready when you are'}</h2>
              </div>
              {data.activeSession ? (
                <LiveSessionClock session={data.activeSession} breakEvents={data.activeBreakEvents} />
              ) : (
                <div className="workday-panel__idle-time"><Clock3 aria-hidden="true" /><span>No active timer</span></div>
              )}
            </div>

            {!data.activeSession && (
              <div className="dashboard-break-method" role="radiogroup" aria-label="Break method for the next session">
                <label><input type="radio" checked={deductionMode === 'tracked'} onChange={() => setDeductionMode('tracked')} /><span>Track breaks</span></label>
                <label><input type="radio" checked={deductionMode === 'configured'} onChange={() => setDeductionMode('configured')} /><span>Deduct {data.settings.defaultBreakMinutes}m</span></label>
              </div>
            )}

            <div className="workday-panel__action">
              <Button onClick={handlePrimaryAction} disabled={actionPending}>
                {data.activeSession ? <LogOut aria-hidden="true" /> : <LogIn aria-hidden="true" />}
                {actionPending ? 'Saving...' : activeBreak ? 'Review & Time Out' : data.activeSession ? 'Time Out' : 'Time In'}
              </Button>
              <Link className="text-link" to="/attendance">Open attendance details <ArrowRight aria-hidden="true" /></Link>
            </div>
            {actionSuccess && (
              <p className="attendance-success attendance-success--panel" role="status">
                <CheckCircle2 aria-hidden="true" />
                <span>{actionSuccess}</span>
              </p>
            )}
            {actionError && <p className="attendance-error" role="alert">{actionError}</p>}
          </section>

          <section className="dashboard-recent" aria-labelledby="recent-title">
            <div className="dashboard-section-heading"><div><p className="eyebrow">Local records</p><h2 id="recent-title">Recent activity</h2></div></div>
            {data.recentActivities.length ? (
              <ul className="activity-preview">
                {data.recentActivities.map((activity) => <ActivityRow key={`${activity.kind}-${activity.id}`} activity={activity} timezone={data.settings.timezone} />)}
              </ul>
            ) : <DashboardEmptyState />}
          </section>
        </div>

        <aside className="dashboard-summary" aria-label="Work summaries">
          <section className="summary-block" aria-labelledby="today-total-title">
            <p className="summary-block__label"><CalendarDays aria-hidden="true" /> Today’s credited hours</p>
            <h2 id="today-total-title">{formatSummaryDuration(data.todayCompletedMilliseconds)}</h2>
            <p>{data.activeSession ? 'Active-session credit is added after Time Out.' : data.completedToday ? 'From completed sessions today.' : 'No completed session today.'}</p>
          </section>

          <section className="summary-block" aria-labelledby="progress-title">
            <p className="summary-block__label">Required-hours progress</p>
            <h2 id="progress-title">{formatSummaryDuration(data.totalCreditedMilliseconds)}</h2>
            <p>{formatHours(data.settings.requiredHours)} required · {progressPercent.toFixed(progressPercent < 10 ? 1 : 0)}%</p>
            <progress value={Math.min(data.totalCreditedMilliseconds, requiredMilliseconds)} max={requiredMilliseconds || 1} aria-label={`${progressPercent.toFixed(1)} percent of required hours completed`} />
          </section>
        </aside>
      </div>
      <TimeOutConfirmDialog
        open={timeOutConfirmOpen}
        isSubmitting={actionPending}
        errorMessage={timeOutConfirmError}
        onCancel={() => {
          if (!actionPending) {
            setTimeOutConfirmOpen(false)
            setTimeOutConfirmError(null)
          }
        }}
        onConfirm={handleConfirmTimeOut}
      />
    </div>
  )
}

function ActivityRow({ activity, timezone }: { activity: DashboardActivity; timezone: string }) {
  return (
    <li>
      <span className="activity-preview__icon">{activity.kind === 'attendance' ? <Clock3 aria-hidden="true" /> : <BookOpenText aria-hidden="true" />}</span>
      <div><strong>{activity.title}</strong><span>{activity.detail}</span></div>
      <time dateTime={activity.timestamp}>{formatInstant(activity.timestamp, timezone)}</time>
    </li>
  )
}

function getGreeting(now: number, timezone: string) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' }).format(now))
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function formatWorkday(now: number, timezone: string) {
  return new Intl.DateTimeFormat(undefined, { timeZone: timezone, weekday: 'long', month: 'long', day: 'numeric' }).format(now)
}

function getFirstName(fullName: string) {
  return fullName.trim().split(/\s+/)[0] || 'there'
}

function formatSummaryDuration(milliseconds: number) {
  const minutes = roundToSummaryMinutes(milliseconds)
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

function formatHours(hours: number) {
  return Number.isInteger(hours) ? String(hours) : hours.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
