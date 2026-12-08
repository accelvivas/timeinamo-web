import {
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  FileEdit,
  Plus,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Button } from '../ui/Button'
import { DeleteRecordDialog } from '../ui/DeleteRecordDialog'
import { StatusIndicator } from '../ui/StatusIndicator'
import { useDexieLiveQuery } from '../../hooks/useDexieLiveQuery'
import {
  queryMonthlyAttendanceCalendar,
  type CalendarDayData,
} from '../../services/attendanceCalendarService'
import { deleteCompletedAttendanceSession } from '../../services/attendanceHistoryService'
import {
  deleteScheduleException,
  listScheduleExceptionsInRange,
  SCHEDULE_EXCEPTION_LABELS,
} from '../../services/scheduleExceptionService'
import type {
  AttendanceSession,
  EntityId,
  ISODate,
  ScheduleException,
  WorkSettings,
} from '../../types/domain'
import { formatCreditedHoursMinutes } from '../../utils/attendanceAccounting'
import {
  CALENDAR_WEEKDAYS,
  formatMonthYearHeading,
  parseDateKeyToYearMonth,
  shiftDateKeyDays,
  shiftYearMonth,
  type CalendarGridCell,
} from '../../utils/attendanceCalendar'
import { formatDurationHuman } from '../../utils/attendanceCorrection'
import {
  formatDateKey,
  formatTimeInZone,
  getLocalDateKey,
  spansMultipleLocalDates,
} from '../../utils/dateTime'
import { computeScheduledDailyMinutes } from '../../utils/progressIntelligence'
import { selectSessionDurations } from '../../utils/sessionDuration'
import { ManualAttendanceDialog } from './ManualAttendanceDialog'
import { ScheduleExceptionDialog } from './ScheduleExceptionDialog'
import { SessionCorrectionDialog } from './SessionCorrectionDialog'
import { SessionDetailDialog } from './SessionDetailDialog'

interface AttendanceCalendarSectionProps {
  profileId: EntityId
  profileName: string
  settings: WorkSettings
  timeFormat?: '12-hour' | '24-hour'
  now: number
}

export function AttendanceCalendarSection({
  profileId,
  profileName,
  settings,
  timeFormat,
  now,
}: AttendanceCalendarSectionProps) {
  const effectiveTimezone = settings.timezone || 'Asia/Manila'
  const requiredHours = settings.requiredHours
  const todayDateKey = getLocalDateKey(now, effectiveTimezone)
  const initialMonth = useMemo(() => parseDateKeyToYearMonth(todayDateKey), [todayDateKey])

  const [viewYear, setViewYear] = useState(initialMonth.year)
  const [viewMonth, setViewMonth] = useState(initialMonth.month)
  const [selectedDate, setSelectedDate] = useState<ISODate>(todayDateKey)
  const [detailSessionId, setDetailSessionId] = useState<EntityId | null>(null)
  const [correctSessionId, setCorrectSessionId] = useState<EntityId | null>(null)
  const [manualDialogOpen, setManualDialogOpen] = useState(false)
  const [editingManualSession, setEditingManualSession] = useState<AttendanceSession | null>(null)
  const [deletingSession, setDeletingSession] = useState<AttendanceSession | null>(null)
  const [exceptionDialogOpen, setExceptionDialogOpen] = useState(false)
  const [deletingException, setDeletingException] = useState<ScheduleException | null>(null)
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!calendarNotice) return
    const timer = window.setTimeout(() => setCalendarNotice(null), 3000)
    return () => window.clearTimeout(timer)
  }, [calendarNotice])

  const calendarQuery = useDexieLiveQuery(
    () =>
      queryMonthlyAttendanceCalendar({
        profileId,
        year: viewYear,
        month: viewMonth,
        timezone: effectiveTimezone,
        requiredHours,
      }),
    [profileId, viewYear, viewMonth, effectiveTimezone, requiredHours],
  )

  const monthHeading = useMemo(
    () => formatMonthYearHeading(viewYear, viewMonth),
    [viewYear, viewMonth],
  )

  const handleNavigateMonth = (delta: number) => {
    const next = shiftYearMonth(viewYear, viewMonth, delta)
    setViewYear(next.year)
    setViewMonth(next.month)
  }

  const handleGoToday = () => {
    const todayYm = parseDateKeyToYearMonth(todayDateKey)
    setViewYear(todayYm.year)
    setViewMonth(todayYm.month)
    setSelectedDate(todayDateKey)
  }

  const handleSelectCell = (cell: CalendarGridCell) => {
    setSelectedDate(cell.dateKey)
    if (!cell.inCurrentMonth) {
      setViewYear(cell.year)
      setViewMonth(cell.month)
    }
  }

  const handleCellKeyDown = (event: KeyboardEvent<HTMLButtonElement>, cell: CalendarGridCell) => {
    let deltaDays = 0
    if (event.key === 'ArrowLeft') deltaDays = -1
    else if (event.key === 'ArrowRight') deltaDays = 1
    else if (event.key === 'ArrowUp') deltaDays = -7
    else if (event.key === 'ArrowDown') deltaDays = 7
    else return

    event.preventDefault()
    const targetDate = shiftDateKeyDays(cell.dateKey, deltaDays)
    const targetYm = parseDateKeyToYearMonth(targetDate)
    setSelectedDate(targetDate)
    if (targetYm.year !== viewYear || targetYm.month !== viewMonth) {
      setViewYear(targetYm.year)
      setViewMonth(targetYm.month)
    }
    window.requestAnimationFrame(() => {
      const nextButton = document.querySelector<HTMLButtonElement>(
        `[data-calendar-date="${targetDate}"]`,
      )
      nextButton?.focus()
    })
  }

  const data = calendarQuery.status === 'ready' ? calendarQuery.value : undefined

  const exceptionsQuery = useDexieLiveQuery(
    async () =>
      data
        ? listScheduleExceptionsInRange(profileId, data.grid.gridStartDate, data.grid.gridEndDate)
        : [],
    [profileId, data?.grid.gridStartDate, data?.grid.gridEndDate],
  )
  const exceptionsByDate = useMemo(() => {
    const map = new Map<ISODate, ScheduleException>()
    if (exceptionsQuery.status === 'ready') {
      for (const ex of exceptionsQuery.value) {
        map.set(ex.exceptionDate, ex)
      }
    }
    return map
  }, [exceptionsQuery])

  const selectedDayData: CalendarDayData | undefined = data?.daysByDate.get(selectedDate)
  const selectedException = exceptionsByDate.get(selectedDate) ?? null

  return (
    <section className="calendar-panel" aria-labelledby="attendance-calendar-title">
      <div className="calendar-panel__header">
        <div>
          <p className="attendance-control__label">Monthly overview</p>
          <h2 id="attendance-calendar-title">Attendance calendar</h2>
          <p className="history-panel__subtitle">
            Local work dates in <strong>{effectiveTimezone}</strong>. Select any date to inspect
            recorded sessions.
          </p>
        </div>

        <div className="calendar-nav" role="group" aria-label="Calendar month navigation">
          <Button
            variant="secondary"
            onClick={() => handleNavigateMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="calendar-nav__month" aria-live="polite">
            {monthHeading}
          </span>
          <Button
            variant="secondary"
            onClick={() => handleNavigateMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
          <Button variant="quiet" onClick={handleGoToday}>
            Today
          </Button>
        </div>
      </div>

      {data && (
        <dl className="calendar-summary" aria-label={`Monthly summary for ${monthHeading}`}>
          <div>
            <dt>Completed workdays</dt>
            <dd className="tabular-cell">{data.monthlySummary.activeDays}</dd>
          </div>
          <div>
            <dt>Total credited hours</dt>
            <dd className="tabular-cell">
              {formatCreditedHoursMinutes(data.monthlySummary.totalCreditedMilliseconds)}
            </dd>
          </div>
          <div>
            <dt>Active sessions</dt>
            <dd className="tabular-cell">{data.monthlySummary.incompleteSessionCount}</dd>
          </div>
        </dl>
      )}

      {calendarQuery.status === 'loading' && (
        <div className="history-state" role="status">
          <span className="loading-state__bar" aria-hidden="true" />
          <span>Loading monthly calendar...</span>
        </div>
      )}

      {calendarQuery.status === 'error' && (
        <div className="history-state" role="alert">
          <p>Attendance calendar could not be loaded from local storage.</p>
        </div>
      )}

      {data && (
        <div className="calendar-layout">
          <div className="calendar-grid-section">
            <div className="calendar-weekdays" role="row" aria-hidden="true">
              {CALENDAR_WEEKDAYS.map((weekday) => (
                <span key={weekday}>{weekday}</span>
              ))}
            </div>

            <div
              className="calendar-grid"
              role="grid"
              aria-label={`Attendance calendar for ${monthHeading}`}
            >
              {data.grid.cells.map((cell) => {
                const dayData = data.daysByDate.get(cell.dateKey)
                const dayException = exceptionsByDate.get(cell.dateKey)
                const isToday = cell.dateKey === todayDateKey
                const isSelected = cell.dateKey === selectedDate
                const status = dayData?.status ?? 'none'
                const statusDescription =
                  status === 'active'
                    ? 'Active session'
                    : status === 'completed'
                      ? `Completed, ${formatCreditedHoursMinutes(dayData?.completedCreditedMilliseconds ?? 0)} credited`
                      : 'No attendance recorded'
                const labelParts = [
                  formatDateKey(cell.dateKey),
                  ...(isToday ? ['Today'] : []),
                  statusDescription,
                  ...(dayData?.hasAdjusted ? ['Adjusted'] : []),
                  ...(dayException ? [SCHEDULE_EXCEPTION_LABELS[dayException.exceptionType]] : []),
                ]

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    data-calendar-date={cell.dateKey}
                    className={[
                      'calendar-cell',
                      !cell.inCurrentMonth ? 'calendar-cell--outside' : '',
                      isToday ? 'calendar-cell--today' : '',
                      isSelected ? 'calendar-cell--selected' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-label={labelParts.join(', ')}
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => handleSelectCell(cell)}
                    onKeyDown={(event) => handleCellKeyDown(event, cell)}
                  >
                    <span className="calendar-cell__day">{cell.dayNumber}</span>
                    <span className="calendar-cell__indicators" aria-hidden="true">
                      {status === 'completed' && (
                        <span className="calendar-dot calendar-dot--completed" />
                      )}
                      {status === 'active' && (
                        <span className="calendar-dot calendar-dot--active" />
                      )}
                      {dayData?.hasAdjusted && (
                        <span className="calendar-dot calendar-dot--adjusted" />
                      )}
                      {dayException && (
                        <span className="calendar-dot calendar-dot--exception" />
                      )}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="calendar-legend" aria-label="Calendar status legend">
              <span>
                <span className="calendar-dot calendar-dot--completed" aria-hidden="true" />
                Completed
              </span>
              <span>
                <span className="calendar-dot calendar-dot--active" aria-hidden="true" />
                Active
              </span>
              <span>
                <span className="calendar-dot calendar-dot--adjusted" aria-hidden="true" />
                Adjusted
              </span>
              <span>
                <span className="calendar-dot calendar-dot--exception" aria-hidden="true" />
                Exception
              </span>
              <span>
                <span className="calendar-today-swatch" aria-hidden="true" />
                Today
              </span>
            </div>
          </div>

          <aside
            className="calendar-day-panel"
            aria-labelledby="calendar-selected-date-title"
          >
            <div className="calendar-day-panel__header">
              <div>
                <p className="attendance-control__label">Selected date</p>
                <h3 id="calendar-selected-date-title">{formatDateKey(selectedDate)}</h3>
              </div>
              <StatusIndicator
                tone={
                  selectedDayData?.status === 'completed' || selectedDayData?.status === 'active'
                    ? 'success'
                    : 'neutral'
                }
                label={
                  selectedDayData?.status === 'active'
                    ? 'Active'
                    : selectedDayData?.status === 'completed'
                      ? 'Completed'
                      : 'No record'
                }
              />
            </div>

            {calendarNotice && (
              <p className="attendance-success calendar-day-notice" role="status">
                <CheckCircle2 aria-hidden="true" />
                <span>{calendarNotice}</span>
              </p>
            )}

            <div className="calendar-day-actions">
              {selectedDate <= todayDateKey && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setCalendarNotice(null)
                    setEditingManualSession(null)
                    setManualDialogOpen(true)
                  }}
                >
                  <Plus aria-hidden="true" /> Add Past Attendance
                </Button>
              )}
              <Button
                variant="quiet"
                onClick={() => {
                  setCalendarNotice(null)
                  setExceptionDialogOpen(true)
                }}
              >
                <CalendarOff aria-hidden="true" />{' '}
                {selectedException ? 'Edit Exception' : 'Schedule Exception'}
              </Button>
            </div>
            {selectedDate > todayDateKey && (
              <p className="calendar-future-note">
                Future dates cannot be recorded as past attendance, but you can add a schedule
                exception for forecasting.
              </p>
            )}

            {selectedException && (
              <div className="calendar-exception-card" role="status">
                <div>
                  <strong>{SCHEDULE_EXCEPTION_LABELS[selectedException.exceptionType]}</strong>
                  <p>
                    {selectedException.expectedWorkMinutes
                      ? `Planned: ${formatCreditedHoursMinutes(selectedException.expectedWorkMinutes * 60_000)}`
                      : 'Excluded from projected workdays'}
                    {selectedException.notes ? ` · ${selectedException.notes}` : ''}
                  </p>
                </div>
                <Button
                  variant="quiet"
                  className="button--delete"
                  aria-label={`Delete schedule exception on ${formatDateKey(selectedDate)}`}
                  onClick={() => setDeletingException(selectedException)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            )}

            {!selectedDayData || selectedDayData.sessions.length === 0 ? (
              <div className="calendar-day-empty">
                <CalendarDays aria-hidden="true" />
                <p>No attendance recorded for this date.</p>
              </div>
            ) : (
              <div className="calendar-day-content">
                {selectedDayData.completedSessionCount > 0 && (
                  <dl className="calendar-day-totals" aria-label="Combined daily totals">
                    <div>
                      <dt>Elapsed</dt>
                      <dd className="tabular-cell">
                        {formatDurationHuman(selectedDayData.completedGrossMilliseconds)}
                      </dd>
                    </div>
                    <div>
                      <dt>Breaks</dt>
                      <dd className="tabular-cell">
                        {formatDurationHuman(selectedDayData.completedBreakMilliseconds)}
                      </dd>
                    </div>
                    <div>
                      <dt>Credited</dt>
                      <dd className="tabular-cell">
                        <strong>
                          {formatDurationHuman(selectedDayData.completedCreditedMilliseconds)}
                        </strong>
                      </dd>
                    </div>
                  </dl>
                )}

                <ul className="calendar-session-list">
                  {selectedDayData.sessions.map((item) => {
                    const { session, breaks, canCorrect } = item
                    const isManual = (session.entryMethod ?? session.source) === 'manual'
                    const durations =
                      session.status === 'in-progress'
                        ? selectSessionDurations(session, breaks, now)
                        : item.durations
                    const isOvernight = spansMultipleLocalDates(
                      session.timeIn,
                      session.timeOut,
                      effectiveTimezone,
                    )

                    return (
                      <li key={session.id} className="calendar-session-card">
                        <div className="calendar-session-card__top">
                          <span className="calendar-session-card__times tabular-cell">
                            <Clock3 aria-hidden="true" />
                            {formatTimeInZone(session.timeIn, effectiveTimezone, timeFormat)} –{' '}
                            {session.timeOut
                              ? formatTimeInZone(session.timeOut, effectiveTimezone, timeFormat)
                              : 'In progress'}
                          </span>
                          <div className="history-status-stack">
                            {isManual && (
                              <span className="history-badge history-badge--manual">
                                Manual Entry
                              </span>
                            )}
                            {session.isAdjusted && (
                              <span className="history-badge history-badge--adjusted">
                                Adjusted
                              </span>
                            )}
                            {isOvernight && (
                              <span className="history-badge history-badge--neutral">
                                Overnight
                              </span>
                            )}
                          </div>
                        </div>

                        {session.workDescription && (
                          <p className="calendar-session-card__desc">{session.workDescription}</p>
                        )}

                        <dl className="calendar-session-card__metrics">
                          <div>
                            <dt>Elapsed</dt>
                            <dd className="tabular-cell">
                              {formatDurationHuman(durations.grossMilliseconds)}
                            </dd>
                          </div>
                          <div>
                            <dt>Break</dt>
                            <dd className="tabular-cell">
                              {formatDurationHuman(durations.unpaidBreakMilliseconds)}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              {session.status === 'in-progress' ? 'Credited (live)' : 'Credited'}
                            </dt>
                            <dd className="tabular-cell">
                              <strong>{formatDurationHuman(durations.creditedMilliseconds)}</strong>
                            </dd>
                          </div>
                        </dl>

                        <div className="calendar-session-card__actions">
                          <Button
                            variant="quiet"
                            onClick={() => setDetailSessionId(session.id)}
                          >
                            <Eye aria-hidden="true" />{' '}
                            {session.isAdjusted ? 'View History' : 'Details'}
                          </Button>
                          {isManual ? (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setCalendarNotice(null)
                                setEditingManualSession(session)
                                setManualDialogOpen(true)
                              }}
                            >
                              <FileEdit aria-hidden="true" /> Edit
                            </Button>
                          ) : (
                            canCorrect && (
                              <Button
                                variant="secondary"
                                onClick={() => setCorrectSessionId(session.id)}
                              >
                                <FileEdit aria-hidden="true" /> Correct
                              </Button>
                            )
                          )}
                          {session.status === 'completed' && (
                            <Button
                              variant="quiet"
                              className="button--delete"
                              aria-label={`Delete attendance record on ${formatDateKey(session.workDate)}`}
                              onClick={() => {
                                setCalendarNotice(null)
                                setDeletingSession(session)
                              }}
                            >
                              <Trash2 aria-hidden="true" /> Delete
                            </Button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </aside>
        </div>
      )}

      <SessionDetailDialog
        sessionId={detailSessionId}
        timezone={effectiveTimezone}
        timeFormat={timeFormat}
        now={now}
        onClose={() => setDetailSessionId(null)}
        onRequestCorrect={(id) => {
          setDetailSessionId(null)
          setCorrectSessionId(id)
        }}
        onRequestDelete={(targetSession) => {
          setDetailSessionId(null)
          setCalendarNotice(null)
          setDeletingSession(targetSession)
        }}
      />

      <SessionCorrectionDialog
        sessionId={correctSessionId}
        profileName={profileName}
        timezone={effectiveTimezone}
        timeFormat={timeFormat}
        onClose={() => setCorrectSessionId(null)}
        onCorrected={(id) => {
          setCorrectSessionId(null)
          setDetailSessionId(id)
        }}
      />

      <ManualAttendanceDialog
        open={manualDialogOpen}
        profileId={profileId}
        profileName={profileName}
        settings={settings}
        timeFormat={timeFormat}
        initialDate={selectedDate}
        editingSession={editingManualSession}
        onClose={() => {
          setManualDialogOpen(false)
          setEditingManualSession(null)
        }}
        onSaved={(saved, mode) => {
          setManualDialogOpen(false)
          setEditingManualSession(null)
          setSelectedDate(saved.workDate)
          const savedYm = parseDateKeyToYearMonth(saved.workDate)
          setViewYear(savedYm.year)
          setViewMonth(savedYm.month)
          const credited = selectSessionDurations(saved, []).creditedMilliseconds
          setCalendarNotice(
            mode === 'created'
              ? `Saved manual attendance for ${formatDateKey(saved.workDate)} (${formatDurationHuman(credited)} credited).`
              : `Updated manual attendance for ${formatDateKey(saved.workDate)} (${formatDurationHuman(credited)} credited).`,
          )
        }}
        onInspectConflict={(conflictId) => {
          setManualDialogOpen(false)
          setEditingManualSession(null)
          setDetailSessionId(conflictId)
        }}
      />

      <DeleteRecordDialog
        open={deletingSession !== null}
        kind="attendance"
        recordTitle={
          deletingSession
            ? `${formatDateKey(deletingSession.workDate)} · ${formatTimeInZone(deletingSession.timeIn, effectiveTimezone, timeFormat)} – ${
                deletingSession.timeOut
                  ? formatTimeInZone(deletingSession.timeOut, effectiveTimezone, timeFormat)
                  : 'No Time Out'
              }`
            : ''
        }
        recordMeta={
          deletingSession
            ? `${formatDurationHuman(
                selectSessionDurations(deletingSession, []).creditedMilliseconds,
              )} credited · ${
                (deletingSession.entryMethod ?? deletingSession.source) === 'manual'
                  ? 'Manual Entry'
                  : 'Local Timer'
              }`
            : undefined
        }
        onCancel={() => setDeletingSession(null)}
        onConfirm={async () => {
          if (!deletingSession) return
          await deleteCompletedAttendanceSession(
            deletingSession.id,
            profileId,
            `Local user (${profileName}) on this browser`,
          )
          setDeletingSession(null)
          setCalendarNotice('Attendance record deleted successfully.')
        }}
      />

      <ScheduleExceptionDialog
        open={exceptionDialogOpen}
        profileId={profileId}
        dateKey={selectedDate}
        defaultDailyMinutes={computeScheduledDailyMinutes(settings)}
        existingException={selectedException}
        onClose={() => setExceptionDialogOpen(false)}
        onSaved={(saved) => {
          setExceptionDialogOpen(false)
          setCalendarNotice(
            `Saved schedule exception (${SCHEDULE_EXCEPTION_LABELS[saved.exceptionType]}) for ${formatDateKey(saved.exceptionDate)}.`,
          )
        }}
      />

      <DeleteRecordDialog
        open={deletingException !== null}
        kind="generic"
        recordTitle={
          deletingException
            ? `${SCHEDULE_EXCEPTION_LABELS[deletingException.exceptionType]} · ${formatDateKey(deletingException.exceptionDate)}`
            : ''
        }
        recordMeta="Removing this schedule exception only affects future completion forecasts. Recorded attendance will not be changed."
        onCancel={() => setDeletingException(null)}
        onConfirm={async () => {
          if (!deletingException) return
          await deleteScheduleException(deletingException.id, profileId)
          setDeletingException(null)
          setCalendarNotice('Schedule exception removed.')
        }}
      />
    </section>
  )
}
