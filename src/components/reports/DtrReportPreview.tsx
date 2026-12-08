import { Clock3 } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { DtrReportData } from '../../types/reports'
import { REPORT_INTEGRITY_NOTE } from '../../types/reports'
import { formatCreditedHoursMinutes } from '../../utils/attendanceAccounting'
import { formatDateKey, formatInstant, formatTimeInZone } from '../../utils/dateTime'

interface DtrReportPreviewProps {
  report: DtrReportData
  timeFormat: '12-hour' | '24-hour'
}

export function DtrReportPreview({ report, timeFormat }: DtrReportPreviewProps) {
  const { header, rows, periodSummary, ojtProgress, hasUnfinishedSessions } = report

  return (
    <article className="report-sheet" aria-label={`${header.reportTitle} document preview`}>
      <header className="report-sheet__header">
        <div>
          <p className="report-sheet__brand">TimeInamo</p>
          <h2>{header.reportTitle}</h2>
        </div>
        <div className="report-sheet__generated">
          <span>Generated {formatInstant(header.generatedAtIso, header.timezone, timeFormat)}</span>
          <span>Time zone: {header.timezone}</span>
        </div>
      </header>

      <dl className="report-meta-grid">
        <div>
          <dt>Name</dt>
          <dd>{header.profileName}</dd>
        </div>
        {header.companyName && (
          <div>
            <dt>Organization</dt>
            <dd>{header.companyName}</dd>
          </div>
        )}
        {header.department && (
          <div>
            <dt>Department</dt>
            <dd>{header.department}</dd>
          </div>
        )}
        <div>
          <dt>Reporting Period</dt>
          <dd>
            {formatDateKey(header.periodStart)} – {formatDateKey(header.periodEnd)}
          </dd>
        </div>
      </dl>

      {hasUnfinishedSessions && (
        <div className="progress-provisional-notice report-no-print" role="status">
          <Clock3 aria-hidden="true" />
          <div>
            <strong>Unfinished work session excluded from credited totals</strong>
            <p>
              An active session falls in this reporting period and is excluded from completed hours.
              You can review or complete it on{' '}
              <Link className="text-link" to="/attendance">
                Attendance
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      <div className="history-table-wrap">
        <table className="history-table report-table">
          <thead>
            <tr>
              <th scope="col">Work Date</th>
              <th scope="col">Day</th>
              <th scope="col">Time In</th>
              <th scope="col">Time Out</th>
              <th scope="col">Elapsed</th>
              <th scope="col">Break</th>
              <th scope="col">Credited</th>
              <th scope="col">Source</th>
              <th scope="col">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.sessionId}>
                <td className="tabular-cell">
                  <strong>{formatDateKey(row.workDate)}</strong>
                </td>
                <td>{row.dayOfWeek.slice(0, 3)}</td>
                <td className="tabular-cell">
                  {formatTimeInZone(row.timeInIso, header.timezone, timeFormat)}
                </td>
                <td className="tabular-cell">
                  {row.timeOutIso
                    ? formatTimeInZone(row.timeOutIso, header.timezone, timeFormat)
                    : 'In progress'}
                </td>
                <td className="tabular-cell">
                  {row.status === 'Completed'
                    ? formatCreditedHoursMinutes(row.elapsedMilliseconds)
                    : '—'}
                </td>
                <td className="tabular-cell">
                  {row.status === 'Completed'
                    ? formatCreditedHoursMinutes(row.breakMilliseconds)
                    : '—'}
                </td>
                <td className="tabular-cell">
                  <strong>
                    {row.status === 'Completed'
                      ? formatCreditedHoursMinutes(row.creditedMilliseconds)
                      : 'Excluded'}
                  </strong>
                </td>
                <td>
                  <span
                    className={`history-badge ${
                      row.entrySource === 'Manual Entry'
                        ? 'history-badge--manual'
                        : 'history-badge--neutral'
                    }`}
                  >
                    {row.entrySource}
                  </span>
                </td>
                <td className="report-remarks-cell">{row.remarks || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="report-summaries">
        <section aria-labelledby="dtr-period-summary-heading">
          <h3 id="dtr-period-summary-heading">Reporting Period Summary</h3>
          <dl className="report-summary-list">
            <div>
              <dt>Recorded workdays</dt>
              <dd className="tabular-cell">{periodSummary.recordedWorkdays}</dd>
            </div>
            <div>
              <dt>Completed sessions</dt>
              <dd className="tabular-cell">{periodSummary.completedSessions}</dd>
            </div>
            <div>
              <dt>Total elapsed</dt>
              <dd className="tabular-cell">
                {formatCreditedHoursMinutes(periodSummary.totalElapsedMilliseconds)}
              </dd>
            </div>
            <div>
              <dt>Total unpaid break</dt>
              <dd className="tabular-cell">
                {formatCreditedHoursMinutes(periodSummary.totalBreakMilliseconds)}
              </dd>
            </div>
            <div>
              <dt>Total credited hours</dt>
              <dd className="tabular-cell">
                <strong>{formatCreditedHoursMinutes(periodSummary.totalCreditedMilliseconds)}</strong>
              </dd>
            </div>
          </dl>
        </section>

        <section aria-labelledby="dtr-ojt-summary-heading">
          <h3 id="dtr-ojt-summary-heading">Overall OJT Progress (All-Time)</h3>
          <dl className="report-summary-list">
            <div>
              <dt>Required OJT hours</dt>
              <dd className="tabular-cell">
                {ojtProgress.hasTarget ? `${ojtProgress.requiredHours}h` : 'Not configured'}
              </dd>
            </div>
            <div>
              <dt>Overall credited hours</dt>
              <dd className="tabular-cell">
                {formatCreditedHoursMinutes(ojtProgress.overallCreditedMilliseconds)}
              </dd>
            </div>
            <div>
              <dt>Remaining required hours</dt>
              <dd className="tabular-cell">
                {ojtProgress.hasTarget
                  ? formatCreditedHoursMinutes(ojtProgress.remainingMilliseconds)
                  : '—'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="report-signatures">
        <div>
          <span className="report-signature-line" />
          <small>Prepared by (Manual signature &amp; date)</small>
        </div>
        <div>
          <span className="report-signature-line" />
          <small>Reviewed by (For manual completion)</small>
        </div>
      </div>

      <footer className="report-sheet__footer">{REPORT_INTEGRITY_NOTE}</footer>
    </article>
  )
}
