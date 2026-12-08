import { AlertTriangle, Clock, FileEdit, History, ShieldAlert, Trash2 } from 'lucide-react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import { StatusIndicator } from '../ui/StatusIndicator'
import { useDexieLiveQuery } from '../../hooks/useDexieLiveQuery'
import { getAttendanceSessionDetail } from '../../services/attendanceHistoryService'
import type { AttendanceSession, EntityId } from '../../types/domain'
import { buildCorrectionDiffItems, formatDurationHuman } from '../../utils/attendanceCorrection'
import { formatDateKey, formatInstant, spansMultipleLocalDates } from '../../utils/dateTime'

interface SessionDetailDialogProps {
  sessionId: EntityId | null
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
  now: number
  onClose: () => void
  onRequestCorrect: (sessionId: EntityId) => void
  onRequestDelete?: (session: AttendanceSession) => void
}

export function SessionDetailDialog({
  sessionId,
  timezone,
  timeFormat,
  now,
  onClose,
  onRequestCorrect,
  onRequestDelete,
}: SessionDetailDialogProps) {
  const detailQuery = useDexieLiveQuery(
    async () => (sessionId ? getAttendanceSessionDetail(sessionId, timezone, now) : null),
    [sessionId, timezone, sessionId ? Math.floor(now / 15_000) : 0],
  )

  const detail = detailQuery.status === 'ready' ? detailQuery.value : null
  const isOvernight = detail
    ? spansMultipleLocalDates(detail.session.timeIn, detail.session.timeOut, timezone)
    : false

  return (
    <DialogShell
      open={sessionId !== null}
      size="wide"
      title={detail ? `Attendance — ${formatDateKey(detail.session.workDate)}` : 'Attendance details'}
      description={`Displayed in ${timezone}. Durations are computed from stored UTC instants.`}
      onClose={onClose}
    >
      <div className="detail-dialog">
        {detailQuery.status === 'loading' && (
          <p className="detail-dialog__muted">Loading session details...</p>
        )}

        {detailQuery.status === 'error' && (
          <p className="attendance-error" role="alert">
            Could not load this attendance session from local storage.
          </p>
        )}

        {detailQuery.status === 'ready' && !detail && (
          <p className="detail-dialog__muted">This attendance session no longer exists.</p>
        )}

        {detail && (
          <>
            <div className="detail-badges">
              <StatusIndicator
                tone={detail.session.status === 'completed' ? 'success' : 'neutral'}
                label={detail.session.status === 'completed' ? 'Completed' : 'In progress'}
              />
              {(detail.session.entryMethod ?? detail.session.source) === 'manual' && (
                <span className="history-badge history-badge--manual">Manual Entry</span>
              )}
              {detail.session.isAdjusted && (
                <span className="history-badge history-badge--adjusted">
                  Adjusted ({detail.corrections.length})
                </span>
              )}
              {detail.isAbnormal && (
                <span className="history-badge history-badge--warning">Needs review</span>
              )}
              {isOvernight && (
                <span className="history-badge history-badge--neutral">Overnight shift</span>
              )}
            </div>

            {detail.anomalyReasons.length > 0 && (
              <div className="detail-warning" role="status">
                <ShieldAlert aria-hidden="true" />
                <div>
                  <strong>Review note</strong>
                  <p>{detail.anomalyReasons.join(' ')}</p>
                </div>
              </div>
            )}

            <dl className="detail-metrics">
              <div>
                <dt>Gross elapsed</dt>
                <dd>{formatDurationHuman(detail.durations.grossMilliseconds)}</dd>
              </div>
              <div>
                <dt>Unpaid break</dt>
                <dd>{formatDurationHuman(detail.durations.unpaidBreakMilliseconds)}</dd>
              </div>
              <div>
                <dt>Credited time</dt>
                <dd>{formatDurationHuman(detail.durations.creditedMilliseconds)}</dd>
              </div>
            </dl>

            <dl className="session-summary">
              <div>
                <dt>Local work date</dt>
                <dd>{formatDateKey(detail.session.workDate)} ({detail.session.workDate})</dd>
              </div>
              <div>
                <dt>Time In</dt>
                <dd>
                  {formatInstant(detail.session.timeIn, timezone, timeFormat)}
                  <small className="utc-subtext">UTC: {detail.session.timeIn}</small>
                </dd>
              </div>
              <div>
                <dt>Time Out</dt>
                <dd>
                  {detail.session.timeOut ? (
                    <>
                      {formatInstant(detail.session.timeOut, timezone, timeFormat)}
                      <small className="utc-subtext">UTC: {detail.session.timeOut}</small>
                    </>
                  ) : (
                    <span>In progress — no Time Out recorded</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Break method</dt>
                <dd>
                  {(detail.session.breakDeductionMode ?? 'tracked') === 'configured'
                    ? `Configured deduction (${detail.session.breakMinutes} minutes)`
                    : `Tracked breaks (${detail.breaks.length} recorded)`}
                </dd>
              </div>
              <div>
                <dt>Entry source</dt>
                <dd>
                  {(detail.session.entryMethod ?? detail.session.source) === 'manual'
                    ? 'Manual Entry (self-reported historical record)'
                    : 'Local timer (captured in real time)'}
                </dd>
              </div>
              {detail.session.createdAt && (
                <div>
                  <dt>Recorded on</dt>
                  <dd>{formatInstant(detail.session.createdAt, timezone, timeFormat)}</dd>
                </div>
              )}
              {detail.session.workDescription && (
                <div>
                  <dt>Activity description</dt>
                  <dd>{detail.session.workDescription}</dd>
                </div>
              )}
              {detail.session.notes && (
                <div>
                  <dt>Notes</dt>
                  <dd>{detail.session.notes}</dd>
                </div>
              )}
            </dl>

            {detail.breaks.length > 0 && (
              <section className="detail-section" aria-labelledby="detail-breaks-heading">
                <h3 id="detail-breaks-heading">
                  <Clock aria-hidden="true" /> Tracked breaks ({detail.breaks.length})
                </h3>
                <ul className="detail-break-list">
                  {detail.breaks.map((event, index) => {
                    const startMs = Date.parse(event.startTime)
                    const endMs = event.endTime ? Date.parse(event.endTime) : Number.NaN
                    const durationMs =
                      Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
                        ? endMs - startMs
                        : null
                    return (
                      <li key={event.id}>
                        <strong>
                          Break {index + 1} · {event.breakType === 'paid' ? 'Paid' : 'Unpaid'}
                          {durationMs !== null ? ` (${formatDurationHuman(durationMs)})` : ''}
                        </strong>
                        <span>
                          {formatInstant(event.startTime, timezone, timeFormat)} →{' '}
                          {event.endTime
                            ? formatInstant(event.endTime, timezone, timeFormat)
                            : event.status === 'open'
                              ? 'Open (in progress)'
                              : 'Missing end time'}
                        </span>
                        {event.reviewFlags && event.reviewFlags.length > 0 && (
                          <small className="detail-break-flag">
                            <AlertTriangle aria-hidden="true" /> {event.reviewFlags.join(', ')}
                          </small>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <section className="detail-section" aria-labelledby="detail-history-heading">
              <h3 id="detail-history-heading">
                <History aria-hidden="true" /> Correction history ({detail.corrections.length})
              </h3>
              {detail.corrections.length === 0 ? (
                <p className="detail-dialog__muted">
                  No corrections recorded. This session reflects its originally captured timestamps.
                </p>
              ) : (
                <ol className="correction-timeline">
                  {detail.corrections.map((correction) => {
                    const diffItems = buildCorrectionDiffItems(correction, timezone, timeFormat)
                    return (
                      <li key={correction.id} className="correction-entry">
                        <div className="correction-entry__meta">
                          <strong>{formatInstant(correction.correctedAt, timezone, timeFormat)}</strong>
                          <span>
                            {correction.correctionSource === 'session-recovery'
                              ? 'Session recovery · '
                              : correction.correctionSource === 'manual-edit'
                                ? 'Manual edit · '
                                : correction.correctionSource === 'deletion-tombstone'
                                  ? 'Deletion record · '
                                  : ''}
                            {correction.actorLabel ?? 'Local device user'}
                          </span>
                        </div>
                        <p className="correction-entry__reason">
                          <strong>Reason:</strong> {correction.reason}
                        </p>
                        {diffItems.length > 0 && (
                          <dl className="correction-diff-list">
                            {diffItems.map((diff) => (
                              <div key={`${correction.id}-${diff.label}`}>
                                <dt>{diff.label}</dt>
                                <dd>
                                  <span className="diff-before">{diff.before}</span>
                                  <span aria-hidden="true"> → </span>
                                  <span className="diff-after">{diff.after}</span>
                                </dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>

            <p className="audit-limitation-note">
              Correction entries are stored locally in this browser for personal transparency. Local
              storage is user-controlled and does not provide employer verification or forensic
              immutability.
            </p>
          </>
        )}

        <div className="dialog-choice-actions">
          <Button variant="quiet" onClick={onClose}>
            Close
          </Button>
          {detail && detail.session.status === 'completed' && onRequestDelete && (
            <Button
              variant="quiet"
              className="button--delete"
              onClick={() => onRequestDelete(detail.session)}
            >
              <Trash2 aria-hidden="true" /> Delete
            </Button>
          )}
          {detail?.canCorrect && (
            <Button onClick={() => onRequestCorrect(detail.session.id)}>
              <FileEdit aria-hidden="true" /> Correct session
            </Button>
          )}
        </div>
      </div>
    </DialogShell>
  )
}
