import type { WeeklyAttendanceAggregate } from '../../utils/attendanceAccounting'
import { formatCreditedHoursMinutes } from '../../utils/attendanceAccounting'
import { formatDateKey } from '../../utils/dateTime'

interface WeeklyCreditedChartProps {
  weeks: WeeklyAttendanceAggregate[]
  weeklyTargetMinutes?: number
}

const MAX_CHART_WEEKS = 8

export function WeeklyCreditedChart({ weeks, weeklyTargetMinutes }: WeeklyCreditedChartProps) {
  if (weeks.length === 0) return null

  // Show up to the latest 8 weeks in chronological order (oldest -> newest).
  const visibleWeeks = weeks.slice(0, MAX_CHART_WEEKS).reverse()
  const targetMs = weeklyTargetMinutes && weeklyTargetMinutes > 0 ? weeklyTargetMinutes * 60_000 : 0
  const maxCreditedMs = Math.max(
    1,
    targetMs,
    ...visibleWeeks.map((week) => week.creditedMilliseconds),
  )

  return (
    <div
      className="weekly-chart"
      role="region"
      aria-label={`Weekly credited hours chart for the latest ${visibleWeeks.length} week${visibleWeeks.length === 1 ? '' : 's'}`}
    >
      <ul className="weekly-chart__list">
        {visibleWeeks.map((week) => {
          const widthPercent =
            week.creditedMilliseconds > 0
              ? Math.max(4, Math.round((week.creditedMilliseconds / maxCreditedMs) * 100))
              : 0
          const rangeLabel = `${formatDateKey(week.weekStart)} – ${formatDateKey(week.weekEnd)}`
          const creditedLabel = formatCreditedHoursMinutes(week.creditedMilliseconds)
          const targetSuffix = targetMs > 0 ? ` / ${formatCreditedHoursMinutes(targetMs)}` : ''
          return (
            <li key={week.weekStart} className="weekly-chart__row">
              <div className="weekly-chart__labels">
                <strong>{rangeLabel}</strong>
                <span>
                  {week.activeDays} active day{week.activeDays === 1 ? '' : 's'}
                </span>
              </div>
              <div
                className="weekly-chart__track"
                role="img"
                aria-label={`${rangeLabel}: ${creditedLabel}${targetSuffix} credited across ${week.activeDays} active day${week.activeDays === 1 ? '' : 's'}`}
              >
                <span
                  className="weekly-chart__bar"
                  style={{ width: `${widthPercent}%` }}
                />
              </div>
              <span className="weekly-chart__value tabular-cell">
                {creditedLabel}
                {targetSuffix && <small className="weekly-chart__target">{targetSuffix}</small>}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
