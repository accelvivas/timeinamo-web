import type { AccomplishmentReportData } from '../../types/reports'
import { REPORT_INTEGRITY_NOTE } from '../../types/reports'
import { formatCreditedHoursMinutes } from '../../utils/attendanceAccounting'
import { formatDateKey, formatInstant } from '../../utils/dateTime'

interface AccomplishmentReportPreviewProps {
  report: AccomplishmentReportData
  timeFormat: '12-hour' | '24-hour'
}

export function AccomplishmentReportPreview({
  report,
  timeFormat,
}: AccomplishmentReportPreviewProps) {
  const { header, days, summary } = report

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
          <dt>Intern / User Name</dt>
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

      <div className="accomplishment-days">
        {days.map((day) => (
          <section key={day.date} className="accomplishment-day">
            <header className="accomplishment-day__header">
              <h3>
                {formatDateKey(day.date)} · {day.dayOfWeek}
              </h3>
              <span className="history-badge history-badge--neutral">
                Credited attendance:{' '}
                {day.hasAttendanceRecord
                  ? formatCreditedHoursMinutes(day.creditedAttendanceMilliseconds)
                  : 'Not recorded'}
              </span>
            </header>

            {day.entries.length === 0 ? (
              <p className="accomplishment-day__empty">No journal entry recorded.</p>
            ) : (
              <ul className="accomplishment-entry-list">
                {day.entries.map(({ log }) => (
                  <li key={log.id} className="accomplishment-entry">
                    <h4>
                      {log.title}
                      {log.category && (
                        <>
                          {' '}
                          <span className="history-badge history-badge--neutral">
                            {log.category}
                          </span>
                        </>
                      )}
                    </h4>
                    {log.description.trim() && (
                      <p className="accomplishment-entry__desc">{log.description}</p>
                    )}
                    {log.notes.trim() && (
                      <p className="accomplishment-entry__notes">
                        <strong>Notes:</strong> {log.notes}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <div className="report-summaries">
        <section aria-labelledby="acc-summary-heading">
          <h3 id="acc-summary-heading">Accomplishment Summary</h3>
          <dl className="report-summary-list">
            <div>
              <dt>Days with journal entries</dt>
              <dd className="tabular-cell">{summary.daysWithJournalEntries}</dd>
            </div>
            <div>
              <dt>Recorded activities</dt>
              <dd className="tabular-cell">{summary.totalActivities}</dd>
            </div>
            <div>
              <dt>Completed attendance hours (period)</dt>
              <dd className="tabular-cell">
                <strong>
                  {formatCreditedHoursMinutes(summary.totalCompletedAttendanceMilliseconds)}
                </strong>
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
