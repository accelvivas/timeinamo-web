import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { AccomplishmentReportPreview } from '../components/reports/AccomplishmentReportPreview'
import { DtrReportPreview } from '../components/reports/DtrReportPreview'
import { Button } from '../components/ui/Button'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import {
  buildAccomplishmentReport,
  buildDtrReport,
  loadReportContext,
  resolvePeriodRange,
} from '../services/reportService'
import type {
  AccomplishmentPeriodPreset,
  DtrPeriodPreset,
  ReportDocumentKind,
  ReportSourceFilter,
} from '../types/reports'
import { triggerTextDownload } from '../utils/attendanceExport'
import { getLocalDateKey } from '../utils/dateTime'
import { serializeAccomplishmentCsv, serializeDtrCsv } from '../utils/reportCsv'
import {
  buildAccomplishmentPdfBytes,
  buildDtrPdfBytes,
  loadPdfLogoJpeg,
} from '../utils/reportPdf'
import { buildDtrXlsxBytes, triggerBinaryDownload } from '../utils/reportXlsx'

export function ReportsPage() {
  const contextQuery = useDexieLiveQuery(loadReportContext, [])
  const timezone =
    contextQuery.status === 'ready' && contextQuery.value
      ? contextQuery.value.settings.timezone || 'Asia/Manila'
      : 'Asia/Manila'
  const todayKey = getLocalDateKey(Date.now(), timezone)

  const [docKind, setDocKind] = useState<ReportDocumentKind>('dtr')
  const [dtrPreset, setDtrPreset] = useState<DtrPeriodPreset>('monthly')
  const [accPreset, setAccPreset] = useState<AccomplishmentPeriodPreset>('weekly')
  const [anchorDate, setAnchorDate] = useState(todayKey)
  const [customStart, setCustomStart] = useState(todayKey)
  const [customEnd, setCustomEnd] = useState(todayKey)
  const [sourceFilter, setSourceFilter] = useState<ReportSourceFilter>('all')
  const [exporting, setExporting] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!statusMessage) return
    const timer = window.setTimeout(() => setStatusMessage(null), 3500)
    return () => window.clearTimeout(timer)
  }, [statusMessage])

  const activePreset = docKind === 'dtr' ? dtrPreset : accPreset
  const range = resolvePeriodRange(activePreset, anchorDate, customStart, customEnd)
  const context = contextQuery.status === 'ready' ? contextQuery.value : undefined

  const reportQuery = useDexieLiveQuery(async () => {
    if (!context || range.invalid) return null
    if (docKind === 'dtr') {
      const title =
        dtrPreset === 'daily'
          ? 'Daily Time Record'
          : dtrPreset === 'weekly'
            ? 'Weekly Time Record'
            : dtrPreset === 'monthly'
              ? 'Monthly Time Record'
              : 'Custom Daily Time Record'
      return {
        kind: 'dtr' as const,
        data: await buildDtrReport({
          context,
          periodStart: range.start,
          periodEnd: range.end,
          sourceFilter,
          reportTitle: title,
        }),
      }
    }
    const title =
      accPreset === 'daily'
        ? 'Daily Accomplishment Report'
        : accPreset === 'weekly'
          ? 'Weekly Accomplishment Report'
          : 'Accomplishment Report'
    return {
      kind: 'accomplishment' as const,
      data: await buildAccomplishmentReport({
        context,
        periodStart: range.start,
        periodEnd: range.end,
        reportTitle: title,
      }),
    }
  }, [context, docKind, dtrPreset, accPreset, range.start, range.end, range.invalid, sourceFilter])

  if (contextQuery.status === 'loading') {
    return (
      <section className="loading-state" role="status">
        <span className="loading-state__bar" aria-hidden="true" />
        <span>Loading reporting workspace...</span>
      </section>
    )
  }

  if (contextQuery.status === 'error' || !context) {
    return (
      <section className="boundary-state" role="alert">
        <AlertTriangle aria-hidden="true" />
        <h1>Reports are unavailable</h1>
        <p>Your local profile or settings could not be read. No records were modified.</p>
      </section>
    )
  }

  const loaded = reportQuery.status === 'ready' ? reportQuery.value : null
  const isEmpty =
    loaded === null
      ? true
      : loaded.kind === 'dtr'
        ? loaded.data.rows.length === 0
        : loaded.data.isEmpty

  const runExport = async (action: () => Promise<void> | void, successText: string) => {
    if (exporting || !loaded || isEmpty) return
    setExporting(true)
    setErrorMessage(null)
    setStatusMessage(null)
    try {
      await action()
      setStatusMessage(successText)
    } catch (error) {
      console.error('Report export failed.', error)
      setErrorMessage('Could not generate the requested export file. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  const fileSlug = `${range.start}_to_${range.end}`

  const handleDownloadPdf = () => {
    if (!loaded) return
    void runExport(async () => {
      const logo = await loadPdfLogoJpeg()
      if (loaded.kind === 'dtr') {
        const bytes = buildDtrPdfBytes(loaded.data, context.timeFormat, logo)
        triggerBinaryDownload(`TimeInamo_DTR_${fileSlug}.pdf`, bytes, 'application/pdf')
      } else {
        const bytes = buildAccomplishmentPdfBytes(loaded.data, context.timeFormat, logo)
        triggerBinaryDownload(
          `TimeInamo_Accomplishment_${fileSlug}.pdf`,
          bytes,
          'application/pdf',
        )
      }
    }, 'PDF report downloaded successfully.')
  }

  const handleDownloadCsv = () => {
    if (!loaded) return
    void runExport(() => {
      if (loaded.kind === 'dtr') {
        const csv = serializeDtrCsv(loaded.data, context.timeFormat)
        triggerTextDownload(`TimeInamo_DTR_${fileSlug}.csv`, csv, 'text/csv;charset=utf-8')
      } else {
        const csv = serializeAccomplishmentCsv(loaded.data, context.timeFormat)
        triggerTextDownload(
          `TimeInamo_Accomplishment_${fileSlug}.csv`,
          csv,
          'text/csv;charset=utf-8',
        )
      }
    }, 'CSV report downloaded successfully.')
  }

  const handleDownloadXlsx = () => {
    if (!loaded || loaded.kind !== 'dtr') return
    void runExport(() => {
      const bytes = buildDtrXlsxBytes(loaded.data, context.timeFormat)
      triggerBinaryDownload(
        `TimeInamo_DTR_${fileSlug}.xlsx`,
        bytes,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
    }, 'Excel (.xlsx) workbook downloaded successfully.')
  }

  return (
    <div className="page-stack">
      <div className="report-no-print">
        <PageSectionHeader
          eyebrow="Documentation & exports"
          title="Reports"
          description="Generate personal Daily Time Records (DTR) and Accomplishment Reports offline from your locally stored attendance and journal records."
        />
      </div>

      <section className="history-panel report-controls report-no-print" aria-label="Report options">
        <div className="report-tabs" role="tablist" aria-label="Report category">
          <button
            type="button"
            role="tab"
            aria-selected={docKind === 'dtr'}
            className={docKind === 'dtr' ? 'report-tab report-tab--active' : 'report-tab'}
            onClick={() => setDocKind('dtr')}
          >
            <FileText aria-hidden="true" /> Daily Time Record (DTR)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={docKind === 'accomplishment'}
            className={
              docKind === 'accomplishment' ? 'report-tab report-tab--active' : 'report-tab'
            }
            onClick={() => setDocKind('accomplishment')}
          >
            <FileSpreadsheet aria-hidden="true" /> Accomplishment Report
          </button>
        </div>

        <div className="history-filters">
          <div className="history-filter-field">
            <label htmlFor="report-period-preset">Report period</label>
            {docKind === 'dtr' ? (
              <select
                id="report-period-preset"
                value={dtrPreset}
                onChange={(e) => setDtrPreset(e.target.value as DtrPeriodPreset)}
              >
                <option value="daily">Daily Time Record</option>
                <option value="weekly">Weekly Time Record (Mon – Sun)</option>
                <option value="monthly">Monthly Time Record</option>
                <option value="custom">Custom Date Range</option>
              </select>
            ) : (
              <select
                id="report-period-preset"
                value={accPreset}
                onChange={(e) => setAccPreset(e.target.value as AccomplishmentPeriodPreset)}
              >
                <option value="daily">Daily Accomplishment Report</option>
                <option value="weekly">Weekly Accomplishment Report (Mon – Sun)</option>
                <option value="custom">Custom Date Range</option>
              </select>
            )}
          </div>

          {activePreset !== 'custom' ? (
            <div className="history-filter-field">
              <label htmlFor="report-anchor-date">Reference date</label>
              <input
                id="report-anchor-date"
                type="date"
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="history-filter-field">
                <label htmlFor="report-custom-start">Start date</label>
                <input
                  id="report-custom-start"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
              </div>
              <div className="history-filter-field">
                <label htmlFor="report-custom-end">End date</label>
                <input
                  id="report-custom-end"
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            </>
          )}

          {docKind === 'dtr' && (
            <div className="history-filter-field">
              <label htmlFor="report-source-filter">Include records</label>
              <select
                id="report-source-filter"
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as ReportSourceFilter)}
              >
                <option value="all">All records</option>
                <option value="completed">Completed attendance only</option>
                <option value="manual">Manual entries only</option>
                <option value="timer">Automatically captured only</option>
              </select>
            </div>
          )}
        </div>

        <div className="report-action-bar">
          <Button onClick={handleDownloadPdf} disabled={exporting || isEmpty || range.invalid}>
            <Download aria-hidden="true" /> Download PDF
          </Button>
          <Button
            variant="secondary"
            onClick={handleDownloadCsv}
            disabled={exporting || isEmpty || range.invalid}
          >
            <Download aria-hidden="true" /> Export CSV
          </Button>
          {docKind === 'dtr' && (
            <Button
              variant="secondary"
              onClick={handleDownloadXlsx}
              disabled={exporting || isEmpty || range.invalid}
            >
              <FileSpreadsheet aria-hidden="true" /> Export Excel (.xlsx)
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={() => window.print()}
            disabled={isEmpty || range.invalid}
          >
            <Printer aria-hidden="true" /> Print Report
          </Button>
        </div>

        {statusMessage && (
          <p className="attendance-success history-delete-notice" role="status">
            <CheckCircle2 aria-hidden="true" />
            <span>{statusMessage}</span>
          </p>
        )}
        {errorMessage && (
          <div className="form-error history-delete-notice" role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{errorMessage}</p>
          </div>
        )}
      </section>

      {range.invalid ? (
        <section className="history-panel">
          <div className="history-empty" role="status">
            <AlertTriangle aria-hidden="true" />
            <div>
              <h3>Invalid date range</h3>
              <p>Ensure the Start date is on or before the End date to generate a report.</p>
            </div>
          </div>
        </section>
      ) : reportQuery.status === 'loading' ? (
        <section className="loading-state" role="status">
          <span className="loading-state__bar" aria-hidden="true" />
          <span>Generating report preview...</span>
        </section>
      ) : isEmpty || !loaded ? (
        <section className="history-panel">
          <div className="history-empty" role="status">
            <FileText aria-hidden="true" />
            <div>
              <h3>No records found for the selected period.</h3>
              <p>
                Adjust the reporting period or filter above to view your saved attendance and
                journal records.
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={() => {
                setAnchorDate(todayKey)
                setCustomStart(todayKey)
                setCustomEnd(todayKey)
                setSourceFilter('all')
              }}
            >
              Reset filters
            </Button>
          </div>
        </section>
      ) : loaded.kind === 'dtr' ? (
        <DtrReportPreview report={loaded.data} timeFormat={context.timeFormat} />
      ) : (
        <AccomplishmentReportPreview report={loaded.data} timeFormat={context.timeFormat} />
      )}
    </div>
  )
}
