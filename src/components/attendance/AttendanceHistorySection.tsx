import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileEdit,
  FilterX,
  History,
  Info,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../ui/Button'
import { DeleteRecordDialog } from '../ui/DeleteRecordDialog'
import { DialogShell } from '../ui/DialogShell'
import { StatusIndicator } from '../ui/StatusIndicator'
import { database } from '../../database/database'
import { useDexieLiveQuery } from '../../hooks/useDexieLiveQuery'
import {
  DEFAULT_HISTORY_PAGE_SIZE,
  deleteCompletedAttendanceSession,
  queryAllFilteredAttendanceForExport,
  queryAttendanceHistory,
  type AttendanceHistorySourceFilter,
  type AttendanceHistoryStatusFilter,
} from '../../services/attendanceHistoryService'
import type { AttendanceSession, EntityId } from '../../types/domain'
import { buildCorrectionDiffItems, formatDurationHuman } from '../../utils/attendanceCorrection'
import {
  buildAttendanceCsv,
  buildAttendanceJsonReport,
  triggerTextDownload,
} from '../../utils/attendanceExport'
import { formatDateKey, formatInstant, formatTimeInZone, spansMultipleLocalDates } from '../../utils/dateTime'
import { selectSessionDurations } from '../../utils/sessionDuration'
import { SessionCorrectionDialog } from './SessionCorrectionDialog'
import { SessionDetailDialog } from './SessionDetailDialog'

interface AttendanceHistorySectionProps {
  profileId: EntityId
  profileName: string
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
  now: number
}

export function AttendanceHistorySection({
  profileId,
  profileName,
  timezone,
  timeFormat,
  now,
}: AttendanceHistorySectionProps) {
  const [specificDate, setSpecificDate] = useState('')
  const [month, setMonth] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [status, setStatus] = useState<AttendanceHistoryStatusFilter>('all')
  const [source, setSource] = useState<AttendanceHistorySourceFilter>('all')
  const [minHours, setMinHours] = useState('')
  const [maxHours, setMaxHours] = useState('')
  const [page, setPage] = useState(1)
  const [detailSessionId, setDetailSessionId] = useState<EntityId | null>(null)
  const [correctSessionId, setCorrectSessionId] = useState<EntityId | null>(null)
  const [deletingTarget, setDeletingTarget] = useState<{
    session: AttendanceSession
    creditedMs: number
  } | null>(null)
  const [deleteSuccessNotice, setDeleteSuccessNotice] = useState<string | null>(null)
  const [auditLogOpen, setAuditLogOpen] = useState(false)
  const [exportStatus, setExportStatus] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!deleteSuccessNotice) return
    const timer = window.setTimeout(() => setDeleteSuccessNotice(null), 3000)
    return () => window.clearTimeout(timer)
  }, [deleteSuccessNotice])

  const recentAuditQuery = useDexieLiveQuery(
    async () =>
      auditLogOpen
        ? database.attendanceCorrections.orderBy('correctedAt').reverse().limit(50).toArray()
        : [],
    [auditLogOpen],
  )

  const minCreditedMinutes =
    minHours.trim() !== '' && Number.isFinite(Number(minHours)) && Number(minHours) >= 0
      ? Math.round(Number(minHours) * 60)
      : undefined
  const maxCreditedMinutes =
    maxHours.trim() !== '' && Number.isFinite(Number(maxHours)) && Number(maxHours) >= 0
      ? Math.round(Number(maxHours) * 60)
      : undefined

  const hasActiveFilters = Boolean(
    specificDate ||
      month ||
      fromDate ||
      toDate ||
      status !== 'all' ||
      source !== 'all' ||
      minHours.trim() !== '' ||
      maxHours.trim() !== '',
  )

  const historyQuery = useDexieLiveQuery(
    () =>
      queryAttendanceHistory({
        profileId,
        timezone,
        specificDate: specificDate || undefined,
        month: month || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        status,
        source,
        minCreditedMinutes,
        maxCreditedMinutes,
        page,
        pageSize: DEFAULT_HISTORY_PAGE_SIZE,
        now,
      }),
    [
      profileId,
      timezone,
      specificDate,
      month,
      fromDate,
      toDate,
      status,
      source,
      minCreditedMinutes,
      maxCreditedMinutes,
      page,
      Math.floor(now / 30_000),
    ],
  )

  const resetFilters = () => {
    setSpecificDate('')
    setMonth('')
    setFromDate('')
    setToDate('')
    setStatus('all')
    setSource('all')
    setMinHours('')
    setMaxHours('')
    setPage(1)
  }

  const handleExport = async (format: 'csv' | 'json') => {
    setExporting(true)
    setExportStatus(null)
    try {
      const items = await queryAllFilteredAttendanceForExport({
        profileId,
        timezone,
        specificDate: specificDate || undefined,
        month: month || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        status,
        source,
        minCreditedMinutes,
        maxCreditedMinutes,
        now,
      })
      if (items.length === 0) {
        setExportStatus('No matching attendance records to export.')
        return
      }
      const dateStamp = new Date().toISOString().slice(0, 10)
      if (format === 'csv') {
        const csv = buildAttendanceCsv(items, { profileName, timezone, timeFormat })
        triggerTextDownload(`timeinamo-attendance-${dateStamp}.csv`, csv, 'text/csv;charset=utf-8')
      } else {
        const report = buildAttendanceJsonReport(items, { profileName, timezone, timeFormat })
        triggerTextDownload(
          `timeinamo-attendance-${dateStamp}.json`,
          JSON.stringify(report, null, 2),
          'application/json;charset=utf-8',
        )
      }
      setExportStatus(`Exported ${items.length} record${items.length === 1 ? '' : 's'} (${format.toUpperCase()}). Adjusted records are marked.`)
    } catch (error) {
      console.error('Attendance export failed.', error)
      setExportStatus('Unable to generate the attendance export.')
    } finally {
      setExporting(false)
    }
  }

  const data = historyQuery.status === 'ready' ? historyQuery.value : undefined
  const rangeStart = data && data.totalCount > 0 ? (data.page - 1) * data.pageSize + 1 : 0
  const rangeEnd = data ? Math.min(data.totalCount, data.page * data.pageSize) : 0

  return (
    <section className="history-panel" aria-labelledby="attendance-history-title">
      <div className="history-panel__header">
        <div>
          <p className="attendance-control__label">Local records</p>
          <h2 id="attendance-history-title">Attendance history</h2>
          <p className="history-panel__subtitle">
            Dates and times shown in <strong>{timezone}</strong>. Adjusted records retain a readable
            local correction trail.
          </p>
        </div>
        <div className="history-export-actions">
          <Button variant="secondary" onClick={() => setAuditLogOpen(true)}>
            <History aria-hidden="true" /> View History
          </Button>
          <Button
            variant="secondary"
            onClick={() => handleExport('csv')}
            disabled={exporting || !data || data.totalCount === 0}
          >
            <Download aria-hidden="true" /> Export CSV
          </Button>
          <Button
            variant="secondary"
            onClick={() => handleExport('json')}
            disabled={exporting || !data || data.totalCount === 0}
          >
            <Download aria-hidden="true" /> Export JSON
          </Button>
        </div>
      </div>

      <div className="history-filters" role="region" aria-label="Filter attendance history">
        <div className="history-filter-field">
          <label htmlFor="filter-specific-date">Specific date</label>
          <input
            id="filter-specific-date"
            type="date"
            value={specificDate}
            onChange={(event) => {
              setSpecificDate(event.target.value)
              setPage(1)
            }}
          />
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-month">Month</label>
          <input
            id="filter-month"
            type="month"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value)
              setPage(1)
            }}
          />
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-from-date">From date</label>
          <input
            id="filter-from-date"
            type="date"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value)
              setPage(1)
            }}
          />
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-to-date">To date</label>
          <input
            id="filter-to-date"
            type="date"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value)
              setPage(1)
            }}
          />
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-status">Status</label>
          <select
            id="filter-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as AttendanceHistoryStatusFilter)
              setPage(1)
            }}
          >
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="in-progress">In progress</option>
            <option value="needs-review">Needs review</option>
            <option value="adjusted">Adjusted</option>
          </select>
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-source">Source</label>
          <select
            id="filter-source"
            value={source}
            onChange={(event) => {
              setSource(event.target.value as AttendanceHistorySourceFilter)
              setPage(1)
            }}
          >
            <option value="all">All sources</option>
            <option value="timer">Live Timer</option>
            <option value="manual">Manual Entry</option>
          </select>
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-min-hours">Min credited (hrs)</label>
          <input
            id="filter-min-hours"
            type="number"
            min="0"
            max="24"
            step="0.5"
            placeholder="0"
            value={minHours}
            onChange={(event) => {
              setMinHours(event.target.value)
              setPage(1)
            }}
          />
        </div>
        <div className="history-filter-field">
          <label htmlFor="filter-max-hours">Max credited (hrs)</label>
          <input
            id="filter-max-hours"
            type="number"
            min="0"
            max="24"
            step="0.5"
            placeholder="24"
            value={maxHours}
            onChange={(event) => {
              setMaxHours(event.target.value)
              setPage(1)
            }}
          />
        </div>
        {hasActiveFilters && (
          <div className="history-filter-reset">
            <Button variant="quiet" onClick={resetFilters}>
              <FilterX aria-hidden="true" /> Clear filters
            </Button>
          </div>
        )}
      </div>

      {data && !data.hasInvalidDateRange && (
        <p className="history-result-count" role="status">
          {data.totalCount === 0
            ? '0 matching attendance records'
            : `${data.totalCount} matching attendance record${data.totalCount === 1 ? '' : 's'}`}
          {hasActiveFilters ? ' (filtered)' : ''}
        </p>
      )}

      {deleteSuccessNotice && (
        <p className="attendance-success history-delete-notice" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{deleteSuccessNotice}</span>
        </p>
      )}

      {exportStatus && (
        <p className="history-export-status" role="status">
          {exportStatus}
        </p>
      )}

      {historyQuery.status === 'loading' && (
        <div className="history-state" role="status">
          <span className="loading-state__bar" aria-hidden="true" />
          <span>Loading attendance history...</span>
        </div>
      )}

      {historyQuery.status === 'error' && (
        <div className="history-state" role="alert">
          <p>Attendance history could not be read from local storage.</p>
        </div>
      )}

      {data?.hasInvalidDateRange && (
        <div className="history-empty" role="status">
          <History aria-hidden="true" />
          <div>
            <h3>Invalid date range</h3>
            <p>The &ldquo;From date&rdquo; is later than the &ldquo;To date&rdquo;. Adjust or clear the date range to view sessions.</p>
          </div>
          <Button variant="secondary" onClick={resetFilters}>
            Clear filters
          </Button>
        </div>
      )}

      {data && !data.hasInvalidDateRange && data.items.length === 0 && (
        <div className="history-empty" role="status">
          <History aria-hidden="true" />
          <div>
            <h3>{hasActiveFilters ? 'No records match your search.' : 'No attendance history yet'}</h3>
            <p>
              {hasActiveFilters
                ? 'Try widening your date range, choosing another month, or clearing filters.'
                : 'Start a session with Time In above. Completed and active records will appear here chronologically.'}
            </p>
          </div>
          {hasActiveFilters && (
            <Button variant="secondary" onClick={resetFilters}>
              Clear filters
            </Button>
          )}
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th scope="col">Work date</th>
                  <th scope="col">Time In</th>
                  <th scope="col">Time Out</th>
                  <th scope="col">Break</th>
                  <th scope="col">Credited</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => {
                  const { session, durations, correctionCount, isAbnormal, canCorrect } = item
                  const isOvernight = spansMultipleLocalDates(
                    session.timeIn,
                    session.timeOut,
                    timezone,
                  )
                  return (
                    <tr key={session.id}>
                      <td>
                        <div className="history-cell-primary">
                          <strong>{formatDateKey(session.workDate)}</strong>
                          {isOvernight && (
                            <span className="history-badge history-badge--neutral">Overnight</span>
                          )}
                        </div>
                      </td>
                      <td className="tabular-cell">
                        {formatTimeInZone(session.timeIn, timezone, timeFormat)}
                      </td>
                      <td className="tabular-cell">
                        {session.timeOut ? (
                          formatTimeInZone(session.timeOut, timezone, timeFormat)
                        ) : (
                          <span className="history-incomplete-label">In progress</span>
                        )}
                      </td>
                      <td className="tabular-cell">
                        {formatDurationHuman(durations.unpaidBreakMilliseconds)}
                      </td>
                      <td className="tabular-cell">
                        <strong>{formatDurationHuman(durations.creditedMilliseconds)}</strong>
                      </td>
                      <td>
                        <div className="history-status-stack">
                          <StatusIndicator
                            tone={session.status === 'completed' ? 'success' : 'neutral'}
                            label={session.status === 'completed' ? 'Completed' : 'In progress'}
                          />
                          {(session.entryMethod ?? session.source) === 'manual' && (
                            <span className="history-badge history-badge--manual">
                              Manual Entry
                            </span>
                          )}
                          {session.isAdjusted && (
                            <span className="history-badge history-badge--adjusted">
                              Adjusted{correctionCount > 0 ? ` (${correctionCount})` : ''}
                            </span>
                          )}
                          {isAbnormal && (
                            <span className="history-badge history-badge--warning">
                              Needs review
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="history-row-actions">
                          <Button
                            variant="quiet"
                            onClick={() => setDetailSessionId(session.id)}
                          >
                            <Eye aria-hidden="true" /> Details
                          </Button>
                          {canCorrect && (
                            <Button
                              variant="secondary"
                              onClick={() => setCorrectSessionId(session.id)}
                            >
                              <FileEdit aria-hidden="true" /> Correct
                            </Button>
                          )}
                          {session.status === 'completed' && (
                            <Button
                              variant="quiet"
                              className="button--delete"
                              aria-label={`Delete attendance record on ${formatDateKey(session.workDate)}`}
                              onClick={() => {
                                setDeleteSuccessNotice(null)
                                setDeletingTarget({
                                  session,
                                  creditedMs: durations.creditedMilliseconds,
                                })
                              }}
                            >
                              <Trash2 aria-hidden="true" /> Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="history-pagination">
            <span>
              Showing {rangeStart}–{rangeEnd} of {data.totalCount} session
              {data.totalCount === 1 ? '' : 's'}
            </span>
            <div className="history-pagination__controls">
              <Button
                variant="secondary"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={data.page <= 1}
              >
                <ChevronLeft aria-hidden="true" /> Previous
              </Button>
              <span className="history-pagination__page">
                Page {data.page} of {data.totalPages}
              </span>
              <Button
                variant="secondary"
                onClick={() => setPage((current) => Math.min(data.totalPages, current + 1))}
                disabled={data.page >= data.totalPages}
              >
                Next <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}

      <div className="history-panel__footer">
        <Info aria-hidden="true" />
        <p>
          Records and correction logs live in this browser&apos;s local database. Because local
          storage is user-controlled, this audit trail supports personal transparency rather than
          employer verification or forensic immutability.
        </p>
      </div>

      <SessionDetailDialog
        sessionId={detailSessionId}
        timezone={timezone}
        timeFormat={timeFormat}
        now={now}
        onClose={() => setDetailSessionId(null)}
        onRequestCorrect={(id) => {
          setDetailSessionId(null)
          setCorrectSessionId(id)
        }}
        onRequestDelete={(targetSession) => {
          setDetailSessionId(null)
          setDeleteSuccessNotice(null)
          setDeletingTarget({
            session: targetSession,
            creditedMs: selectSessionDurations(targetSession, []).creditedMilliseconds,
          })
        }}
      />

      <DeleteRecordDialog
        open={deletingTarget !== null}
        kind="attendance"
        recordTitle={
          deletingTarget
            ? `${formatDateKey(deletingTarget.session.workDate)} · ${formatTimeInZone(deletingTarget.session.timeIn, timezone, timeFormat)} – ${
                deletingTarget.session.timeOut
                  ? formatTimeInZone(deletingTarget.session.timeOut, timezone, timeFormat)
                  : 'No Time Out'
              }`
            : ''
        }
        recordMeta={
          deletingTarget
            ? `${formatDurationHuman(deletingTarget.creditedMs)} credited · ${
                (deletingTarget.session.entryMethod ?? deletingTarget.session.source) === 'manual'
                  ? 'Manual Entry'
                  : 'Local Timer'
              }`
            : undefined
        }
        onCancel={() => setDeletingTarget(null)}
        onConfirm={async () => {
          if (!deletingTarget) return
          await deleteCompletedAttendanceSession(
            deletingTarget.session.id,
            profileId,
            `Local user (${profileName}) on this browser`,
          )
          setDeletingTarget(null)
          setDeleteSuccessNotice('Attendance record deleted successfully.')
        }}
      />

      <SessionCorrectionDialog
        sessionId={correctSessionId}
        profileName={profileName}
        timezone={timezone}
        timeFormat={timeFormat}
        onClose={() => setCorrectSessionId(null)}
        onCorrected={(id) => {
          setCorrectSessionId(null)
          setDetailSessionId(id)
        }}
      />

      <DialogShell
        open={auditLogOpen}
        size="wide"
        title="Correction & deletion history"
        description="Chronological local log of session corrections, recoveries, and deleted manual records."
        onClose={() => setAuditLogOpen(false)}
      >
        <div className="detail-dialog">
          {recentAuditQuery.status === 'loading' && (
            <p className="detail-dialog__muted">Loading correction history...</p>
          )}
          {recentAuditQuery.status === 'ready' && recentAuditQuery.value.length === 0 && (
            <p className="detail-dialog__muted">No attendance corrections or deletions recorded yet.</p>
          )}
          {recentAuditQuery.status === 'ready' && recentAuditQuery.value.length > 0 && (
            <ol className="correction-timeline">
              {recentAuditQuery.value.map((entry) => {
                const diffs = buildCorrectionDiffItems(entry, timezone, timeFormat)
                return (
                  <li key={entry.id} className="correction-entry">
                    <div className="correction-entry__meta">
                      <strong>{formatInstant(entry.correctedAt, timezone, timeFormat)}</strong>
                      <span>
                        {entry.action === 'delete'
                          ? 'Deleted record · '
                          : entry.correctionSource === 'session-recovery'
                            ? 'Session recovery · '
                            : entry.correctionSource === 'manual-edit'
                              ? 'Manual edit · '
                              : 'Correction · '}
                        {entry.actorLabel ?? 'Local device user'}
                      </span>
                    </div>
                    <p className="correction-entry__reason">
                      <strong>Reason:</strong> {entry.reason}
                    </p>
                    {entry.action === 'delete' && entry.previousValues.workDate ? (
                      <p className="detail-dialog__muted">
                        Removed {formatDateKey(entry.previousValues.workDate)} (
                        {formatDurationHuman(entry.previousValues.creditedMilliseconds ?? 0)}{' '}
                        credited) from active totals.
                      </p>
                    ) : (
                      diffs.length > 0 && (
                        <dl className="correction-diff-list">
                          {diffs.map((diff) => (
                            <div key={`${entry.id}-${diff.label}`}>
                              <dt>{diff.label}</dt>
                              <dd>
                                <span className="diff-before">{diff.before}</span>
                                <span aria-hidden="true"> → </span>
                                <span className="diff-after">{diff.after}</span>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      )
                    )}
                  </li>
                )
              })}
            </ol>
          )}
          <p className="audit-limitation-note">
            This is a local accountability log stored in this browser—not a tamper-proof or
            employer-verified audit log.
          </p>
          <div className="dialog-choice-actions">
            <Button variant="quiet" onClick={() => setAuditLogOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </DialogShell>
    </section>
  )
}
