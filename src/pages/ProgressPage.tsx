import {
  AlertTriangle,
  BarChart3,
  CalendarCheck2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FilterX,
  Info,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { WeeklyCreditedChart } from '../components/progress/WeeklyCreditedChart'
import { Button } from '../components/ui/Button'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import { getProgressReport } from '../services/progressService'
import {
  ATTENDANCE_ACCOUNTING_POLICY,
  formatCreditedHoursMinutes,
} from '../utils/attendanceAccounting'
import { formatDateKey, formatInstant } from '../utils/dateTime'
import type { PredictionMode } from '../utils/progressIntelligence'

const DAILY_PAGE_SIZE = 10

function formatTargetHours(hours: number): string {
  if (hours <= 0) return 'Not configured'
  return Number.isInteger(hours)
    ? `${hours}h`
    : `${hours.toLocaleString(undefined, { maximumFractionDigits: 2 })}h`
}

function formatMonthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  if (!y || !m) return monthKey
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, 15, 12, 0, 0)))
}

export function ProgressPage() {
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [dailyPage, setDailyPage] = useState(1)
  const [predictionMode, setPredictionMode] = useState<PredictionMode>('planned-schedule')

  const reportQuery = useDexieLiveQuery(
    () =>
      getProgressReport({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        predictionMode,
      }),
    [fromDate, toDate, predictionMode],
  )

  if (reportQuery.status === 'loading') {
    return (
      <section className="loading-state" role="status">
        <span className="loading-state__bar" aria-hidden="true" />
        <span>Calculating attendance progress...</span>
      </section>
    )
  }

  if (reportQuery.status === 'error' || !reportQuery.value) {
    return (
      <section className="boundary-state" role="alert">
        <AlertTriangle aria-hidden="true" />
        <h1>Progress is unavailable</h1>
        <p>Your local profile or attendance records could not be read. No data was changed.</p>
      </section>
    )
  }

  const {
    settings,
    overall,
    period,
    prediction,
    weeklyGoal,
    insights,
    hasDateFilter,
    hasInvalidDateRange,
    activeSession,
  } = reportQuery.value

  const clearRange = () => {
    setFromDate('')
    setToDate('')
    setDailyPage(1)
  }

  const totalDailyPages = Math.max(1, Math.ceil(period.dailyAggregates.length / DAILY_PAGE_SIZE))
  const safeDailyPage = Math.min(dailyPage, totalDailyPages)
  const dailyOffset = (safeDailyPage - 1) * DAILY_PAGE_SIZE
  const visibleDailyRows = period.dailyAggregates.slice(
    dailyOffset,
    dailyOffset + DAILY_PAGE_SIZE,
  )

  const percentDisplay =
    overall.completionPercent === null
      ? '—'
      : `${overall.completionPercent.toFixed(overall.completionPercent < 10 ? 1 : 0)}%`

  return (
    <div className="page-stack">
      <PageSectionHeader
        eyebrow="Personal OJT & work summary"
        title="Progress"
        description={`Finalized attendance totals derived from saved sessions, breaks, and corrections in ${settings.timezone}.`}
      />

      {activeSession && (
        <div className="progress-provisional-notice" role="status">
          <Clock3 aria-hidden="true" />
          <div>
            <strong>1 in-progress session excluded from finalized totals (provisional)</strong>
            <p>
              Started {formatInstant(activeSession.timeIn, settings.timezone)}. Its hours will be
              counted here after you confirm Time Out on{' '}
              <Link className="text-link" to="/attendance">
                Attendance
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      <section className="progress-overview" aria-labelledby="progress-overview-title">
        <div className="progress-overview__header">
          <div>
            <p className="attendance-control__label">Overall target progress</p>
            <h2 id="progress-overview-title">
              {formatCreditedHoursMinutes(overall.totalCreditedMilliseconds)} credited
              {overall.hasTarget ? ` of ${formatTargetHours(overall.requiredHours)}` : ''}
            </h2>
          </div>
          <span className="progress-percent-badge" aria-label={`Completion percentage ${percentDisplay}`}>
            <Target aria-hidden="true" />
            {overall.hasTarget ? `${percentDisplay} complete` : 'No target set'}
          </span>
        </div>

        {overall.hasTarget ? (
          <div className="progress-bar-wrap">
            <progress
              value={Math.min(overall.totalCreditedMilliseconds, overall.targetMilliseconds)}
              max={overall.targetMilliseconds}
              aria-label={`${percentDisplay} of ${formatTargetHours(overall.requiredHours)} target completed`}
            />
          </div>
        ) : (
          <p className="progress-target-note">
            Required hours target is set to 0. Completion percentage and remaining hours are not
            calculated until a positive target is configured.
          </p>
        )}

        <dl className="progress-kpi-grid">
          <div>
            <dt>Target hours</dt>
            <dd>{formatTargetHours(overall.requiredHours)}</dd>
          </div>
          <div>
            <dt>Total credited</dt>
            <dd>{formatCreditedHoursMinutes(overall.totalCreditedMilliseconds)}</dd>
          </div>
          <div>
            <dt>Remaining hours</dt>
            <dd>
              {overall.hasTarget
                ? formatCreditedHoursMinutes(overall.remainingMilliseconds)
                : '—'}
            </dd>
            {overall.excessMilliseconds > 0 && (
              <small className="progress-kpi-subtext">
                +{formatCreditedHoursMinutes(overall.excessMilliseconds)} above target
              </small>
            )}
          </div>
          <div>
            <dt>Active days</dt>
            <dd>{overall.activeDays}</dd>
            <small className="progress-kpi-subtext">
              {overall.completedSessionCount} completed session
              {overall.completedSessionCount === 1 ? '' : 's'}
              {overall.adjustedSessionCount > 0 ? ` · ${overall.adjustedSessionCount} adjusted` : ''}
            </small>
          </div>
        </dl>

        <dl className="progress-accounting-split" aria-label="Overall elapsed, break, and credited breakdown">
          <div>
            <dt>Gross elapsed time</dt>
            <dd className="tabular-cell">
              {formatCreditedHoursMinutes(overall.totalGrossMilliseconds)}
            </dd>
          </div>
          <div>
            <dt>Unpaid break deductions</dt>
            <dd className="tabular-cell">
              − {formatCreditedHoursMinutes(overall.totalBreakMilliseconds)}
            </dd>
          </div>
          <div>
            <dt>Finalized credited time</dt>
            <dd className="tabular-cell">
              <strong>{formatCreditedHoursMinutes(overall.totalCreditedMilliseconds)}</strong>
            </dd>
          </div>
        </dl>
      </section>

      <div className="progress-intelligence-grid">
        <section className="foundation-panel" aria-labelledby="estimated-completion-title">
          <div className="foundation-panel__heading">
            <div>
              <p className="attendance-control__label">C1 · OJT Forecast</p>
              <h2 id="estimated-completion-title">Estimated Completion</h2>
              <p>{prediction.methodologyLabel}. Estimates are not guaranteed.</p>
            </div>
            <div className="prediction-mode-toggle" role="radiogroup" aria-label="Prediction mode">
              <button
                type="button"
                className={
                  predictionMode === 'planned-schedule'
                    ? 'report-tab report-tab--active'
                    : 'report-tab'
                }
                aria-pressed={predictionMode === 'planned-schedule'}
                onClick={() => setPredictionMode('planned-schedule')}
              >
                Planned schedule
              </button>
              <button
                type="button"
                className={
                  predictionMode === 'historical-average'
                    ? 'report-tab report-tab--active'
                    : 'report-tab'
                }
                aria-pressed={predictionMode === 'historical-average'}
                onClick={() => setPredictionMode('historical-average')}
              >
                Recorded average
              </button>
            </div>
          </div>

          <div className="intelligence-body">
            {prediction.status === 'projected' && prediction.estimatedCompletionDate ? (
              <>
                <div className="prediction-hero">
                  <CalendarCheck2 aria-hidden="true" />
                  <div>
                    <p className="prediction-hero__date">
                      {formatDateKey(prediction.estimatedCompletionDate)}
                    </p>
                    <p className="prediction-hero__sub">{prediction.message}</p>
                  </div>
                </div>
                <dl className="intelligence-metrics">
                  <div>
                    <dt>Remaining hours</dt>
                    <dd className="tabular-cell">
                      {formatCreditedHoursMinutes(prediction.remainingMinutes * 60_000)}
                    </dd>
                  </div>
                  <div>
                    <dt>Estimated workdays left</dt>
                    <dd className="tabular-cell">{prediction.remainingWorkdays}</dd>
                  </div>
                  <div>
                    <dt>Expected / workday</dt>
                    <dd className="tabular-cell">
                      {prediction.expectedDailyMinutes
                        ? formatCreditedHoursMinutes(prediction.expectedDailyMinutes * 60_000)
                        : '—'}
                    </dd>
                  </div>
                </dl>
              </>
            ) : (
              <div className="intelligence-empty">
                <p>
                  <strong>{prediction.message}</strong>
                </p>
                {prediction.status === 'insufficient-history' && (
                  <Button
                    variant="secondary"
                    onClick={() => setPredictionMode('planned-schedule')}
                  >
                    Use planned schedule instead
                  </Button>
                )}
              </div>
            )}
            <p className="intelligence-footnote">
              Accounts for your configured working days, break preference, and{' '}
              <Link className="text-link" to="/attendance">
                calendar schedule exceptions
              </Link>
              . Projected hours are never added to credited totals.
            </p>
          </div>
        </section>

        <section className="foundation-panel" aria-labelledby="weekly-goal-title">
          <div className="foundation-panel__heading">
            <div>
              <p className="attendance-control__label">C2 · Weekly Target</p>
              <h2 id="weekly-goal-title">Weekly Work Goal</h2>
              <p>
                Current week: {formatDateKey(weeklyGoal.currentWeekStart)} –{' '}
                {formatDateKey(weeklyGoal.currentWeekEnd)} (Mon – Sun)
              </p>
            </div>
            <Link className="text-link" to="/settings">
              {weeklyGoal.enabled ? 'Edit goal' : 'Configure goal'}
            </Link>
          </div>

          <div className="intelligence-body">
            {weeklyGoal.enabled ? (
              <>
                <div className="weekly-goal-summary">
                  <div>
                    <p className="weekly-goal-summary__value tabular-cell">
                      {formatCreditedHoursMinutes(weeklyGoal.currentWeekCreditedMinutes * 60_000)}{' '}
                      <span>of {formatTargetHours(weeklyGoal.targetHours)}</span>
                    </p>
                    <p className="prediction-hero__sub">
                      {weeklyGoal.currentWeekRemainingMinutes > 0
                        ? `${formatCreditedHoursMinutes(weeklyGoal.currentWeekRemainingMinutes * 60_000)} remaining this week`
                        : 'Weekly target met'}
                    </p>
                  </div>
                  <span className="progress-percent-badge">
                    {weeklyGoal.currentWeekAchievementPercent !== null
                      ? `${Math.round(weeklyGoal.currentWeekAchievementPercent)}%`
                      : '—'}
                  </span>
                </div>
                <div className="progress-bar-wrap progress-bar-wrap--compact">
                  <progress
                    value={Math.min(
                      weeklyGoal.currentWeekCreditedMinutes,
                      weeklyGoal.targetMinutes,
                    )}
                    max={weeklyGoal.targetMinutes}
                    aria-label={`Weekly goal progress ${Math.round(weeklyGoal.currentWeekAchievementPercent ?? 0)} percent`}
                  />
                </div>
                {weeklyGoal.history.length > 0 && (
                  <ul className="weekly-goal-history" aria-label="Recent weekly goal history">
                    {weeklyGoal.history.slice(0, 4).map((item) => (
                      <li key={item.weekStart}>
                        <span>
                          {formatDateKey(item.weekStart)} – {formatDateKey(item.weekEnd)}
                        </span>
                        <strong className="tabular-cell">
                          {formatCreditedHoursMinutes(item.creditedMinutes * 60_000)} /{' '}
                          {formatTargetHours(weeklyGoal.targetHours)}
                        </strong>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <div className="intelligence-empty">
                <p>
                  Weekly goal tracking is disabled. Enable it in{' '}
                  <Link className="text-link" to="/settings">
                    Settings
                  </Link>{' '}
                  to track weekly credited targets without modifying recorded hours.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="foundation-panel" aria-labelledby="progress-insights-title">
        <div className="foundation-panel__heading">
          <div>
            <p className="attendance-control__label">C4 · Analytics</p>
            <h2 id="progress-insights-title">Progress Insights</h2>
            <p>Derived strictly from your completed attendance records.</p>
          </div>
        </div>

        <div className="intelligence-body">
          <dl className="progress-kpi-grid progress-kpi-grid--bordered">
            <div>
              <dt>Average / completed workday</dt>
              <dd className="tabular-cell">
                {insights.averageMinutesPerWorkday !== null
                  ? formatCreditedHoursMinutes(insights.averageMinutesPerWorkday * 60_000)
                  : '—'}
              </dd>
              <small className="progress-kpi-subtext">Distinct completed days</small>
            </div>
            <div>
              <dt>Best recorded workday</dt>
              <dd className="tabular-cell">
                {insights.bestWorkday
                  ? formatCreditedHoursMinutes(insights.bestWorkday.creditedMilliseconds)
                  : '—'}
              </dd>
              <small className="progress-kpi-subtext">
                {insights.bestWorkday
                  ? `${formatDateKey(insights.bestWorkday.workDate)} (${insights.bestWorkday.sessionCount} session${insights.bestWorkday.sessionCount === 1 ? '' : 's'})`
                  : 'No completed workday yet'}
              </small>
            </div>
            <div>
              <dt>Month-over-month</dt>
              <dd className="tabular-cell">
                {formatCreditedHoursMinutes(insights.monthComparison.currentMonthMinutes * 60_000)}
              </dd>
              <small className="progress-kpi-subtext">
                vs {formatCreditedHoursMinutes(insights.monthComparison.previousMonthMinutes * 60_000)}{' '}
                last month (current month in progress)
              </small>
            </div>
            <div>
              <dt>Actual vs. planned cumulative</dt>
              <dd className="tabular-cell">
                {formatCreditedHoursMinutes(insights.actualCumulativeMinutes * 60_000)}
              </dd>
              <small className="progress-kpi-subtext">
                {insights.projectedCumulativeMinutes !== null
                  ? `Planned pace: ${formatCreditedHoursMinutes(insights.projectedCumulativeMinutes * 60_000)}`
                  : 'Set an OJT start date in Settings to compare'}
              </small>
            </div>
          </dl>

          {insights.observations.length > 0 && (
            <ul className="insights-observations" aria-label="Factual progress observations">
              {insights.observations.map((obs) => (
                <li key={obs}>
                  <Sparkles aria-hidden="true" />
                  <span>{obs}</span>
                </li>
              ))}
            </ul>
          )}

          {insights.monthlyAggregates.length > 0 && (
            <div className="insights-monthly">
              <h3 className="progress-subpanel__title">
                <TrendingUp aria-hidden="true" style={{ display: 'inline', width: 15, height: 15, marginRight: 6 }} />
                Monthly credited hours (actuals only)
              </h3>
              <div className="history-table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th scope="col">Month</th>
                      <th scope="col">Completed days</th>
                      <th scope="col">Sessions</th>
                      <th scope="col">Credited hours</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insights.monthlyAggregates.map((month) => (
                      <tr key={month.monthKey}>
                        <td>
                          <strong>{formatMonthKeyLabel(month.monthKey)}</strong>
                        </td>
                        <td className="tabular-cell">{month.activeDays}</td>
                        <td className="tabular-cell">{month.sessionCount}</td>
                        <td className="tabular-cell">
                          <strong>
                            {formatCreditedHoursMinutes(month.creditedMinutes * 60_000)}
                          </strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="history-panel" aria-labelledby="progress-period-title">
        <div className="history-panel__header">
          <div>
            <p className="attendance-control__label">
              {hasDateFilter ? 'Filtered period' : 'All recorded dates'}
            </p>
            <h2 id="progress-period-title">Weekly &amp; daily breakdown</h2>
            <p className="history-panel__subtitle">
              Optional local work-date range filter ({settings.timezone}). Weeks run Monday through
              Sunday.
            </p>
          </div>
        </div>

        <div className="history-filters" role="region" aria-label="Filter progress date range">
          <div className="history-filter-field">
            <label htmlFor="progress-from-date">From date</label>
            <input
              id="progress-from-date"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value)
                setDailyPage(1)
              }}
            />
          </div>
          <div className="history-filter-field">
            <label htmlFor="progress-to-date">To date</label>
            <input
              id="progress-to-date"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value)
                setDailyPage(1)
              }}
            />
          </div>
          {hasDateFilter && (
            <div className="history-filter-reset">
              <Button variant="quiet" onClick={clearRange}>
                <FilterX aria-hidden="true" /> Clear range
              </Button>
            </div>
          )}
        </div>

        {hasInvalidDateRange && (
          <div className="history-empty" role="status">
            <CalendarDays aria-hidden="true" />
            <div>
              <h3>Invalid date range</h3>
              <p>
                The &ldquo;From date&rdquo; is later than the &ldquo;To date&rdquo;. Adjust or clear
                the range to view period totals.
              </p>
            </div>
            <Button variant="secondary" onClick={clearRange}>
              Clear range
            </Button>
          </div>
        )}

        {!hasInvalidDateRange && period.completedSessionCount === 0 && (
          <div className="history-empty" role="status">
            <BarChart3 aria-hidden="true" />
            <div>
              <h3>
                {hasDateFilter
                  ? 'No completed sessions in this date range'
                  : 'No finalized attendance records yet'}
              </h3>
              <p>
                {hasDateFilter
                  ? 'Try widening the date range or clearing the filter.'
                  : 'Complete a session on Attendance or Home to see daily and weekly aggregates here.'}
              </p>
            </div>
            {hasDateFilter && (
              <Button variant="secondary" onClick={clearRange}>
                Clear range
              </Button>
            )}
          </div>
        )}

        {!hasInvalidDateRange && period.completedSessionCount > 0 && (
          <>
            {hasDateFilter && (
              <dl className="progress-period-strip" aria-label="Selected period totals">
                <div>
                  <dt>Period elapsed</dt>
                  <dd className="tabular-cell">
                    {formatCreditedHoursMinutes(period.totalGrossMilliseconds)}
                  </dd>
                </div>
                <div>
                  <dt>Period breaks</dt>
                  <dd className="tabular-cell">
                    {formatCreditedHoursMinutes(period.totalBreakMilliseconds)}
                  </dd>
                </div>
                <div>
                  <dt>Period credited</dt>
                  <dd className="tabular-cell">
                    <strong>{formatCreditedHoursMinutes(period.totalCreditedMilliseconds)}</strong>
                  </dd>
                </div>
                <div>
                  <dt>Period active days</dt>
                  <dd className="tabular-cell">{period.activeDays}</dd>
                </div>
              </dl>
            )}

            <div className="progress-subpanel">
              <h3 className="progress-subpanel__title">Weekly credited hours (Monday – Sunday)</h3>
              <WeeklyCreditedChart
                weeks={period.weeklyAggregates}
                weeklyTargetMinutes={weeklyGoal.enabled ? weeklyGoal.targetMinutes : undefined}
              />
            </div>

            <div className="history-table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th scope="col">Week (Mon – Sun)</th>
                    <th scope="col">Active days</th>
                    <th scope="col">Sessions</th>
                    <th scope="col">Elapsed</th>
                    <th scope="col">Breaks</th>
                    <th scope="col">Credited</th>
                  </tr>
                </thead>
                <tbody>
                  {period.weeklyAggregates.map((week) => (
                    <tr key={week.weekStart}>
                      <td>
                        <strong>
                          {formatDateKey(week.weekStart)} – {formatDateKey(week.weekEnd)}
                        </strong>
                      </td>
                      <td className="tabular-cell">{week.activeDays}</td>
                      <td className="tabular-cell">
                        {week.sessionCount}
                        {week.adjustedCount > 0 && (
                          <span className="history-badge history-badge--adjusted progress-inline-badge">
                            {week.adjustedCount} adjusted
                          </span>
                        )}
                      </td>
                      <td className="tabular-cell">
                        {formatCreditedHoursMinutes(week.grossMilliseconds)}
                      </td>
                      <td className="tabular-cell">
                        {formatCreditedHoursMinutes(week.breakMilliseconds)}
                      </td>
                      <td className="tabular-cell">
                        <strong>{formatCreditedHoursMinutes(week.creditedMilliseconds)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="progress-subpanel progress-subpanel--daily">
              <h3 className="progress-subpanel__title">
                Daily breakdown ({period.dailyAggregates.length} active day
                {period.dailyAggregates.length === 1 ? '' : 's'})
              </h3>
            </div>

            <div className="history-table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th scope="col">Local work date</th>
                    <th scope="col">Sessions</th>
                    <th scope="col">Elapsed</th>
                    <th scope="col">Breaks</th>
                    <th scope="col">Credited</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDailyRows.map((day) => (
                    <tr key={day.workDate}>
                      <td>
                        <strong>{formatDateKey(day.workDate)}</strong>
                      </td>
                      <td className="tabular-cell">
                        {day.sessionCount}
                        {day.adjustedCount > 0 && (
                          <span className="history-badge history-badge--adjusted progress-inline-badge">
                            {day.adjustedCount} adjusted
                          </span>
                        )}
                      </td>
                      <td className="tabular-cell">
                        {formatCreditedHoursMinutes(day.grossMilliseconds)}
                      </td>
                      <td className="tabular-cell">
                        {formatCreditedHoursMinutes(day.breakMilliseconds)}
                      </td>
                      <td className="tabular-cell">
                        <strong>{formatCreditedHoursMinutes(day.creditedMilliseconds)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalDailyPages > 1 && (
              <div className="history-pagination">
                <span>
                  Showing {dailyOffset + 1}–
                  {Math.min(period.dailyAggregates.length, dailyOffset + DAILY_PAGE_SIZE)} of{' '}
                  {period.dailyAggregates.length} active days
                </span>
                <div className="history-pagination__controls">
                  <Button
                    variant="secondary"
                    onClick={() => setDailyPage((current) => Math.max(1, current - 1))}
                    disabled={safeDailyPage <= 1}
                  >
                    <ChevronLeft aria-hidden="true" /> Previous
                  </Button>
                  <span className="history-pagination__page">
                    Page {safeDailyPage} of {totalDailyPages}
                  </span>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setDailyPage((current) => Math.min(totalDailyPages, current + 1))
                    }
                    disabled={safeDailyPage >= totalDailyPages}
                  >
                    Next <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        <div className="history-panel__footer">
          <Info aria-hidden="true" />
          <p>
            <strong>Accounting policy:</strong> {ATTENDANCE_ACCOUNTING_POLICY.allocationDescription}{' '}
            {ATTENDANCE_ACCOUNTING_POLICY.weekBoundaryDescription}{' '}
            {ATTENDANCE_ACCOUNTING_POLICY.incompleteSessionDescription} Personal progress totals are
            computed locally and are not employer-verified.
          </p>
        </div>
      </section>
    </div>
  )
}
