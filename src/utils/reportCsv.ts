import type { AccomplishmentReportData, DtrReportData } from '../types/reports'
import { REPORT_INTEGRITY_NOTE } from '../types/reports'
import { formatCreditedHoursMinutes } from './attendanceAccounting'
import { formatInstant, formatTimeInZone } from './dateTime'

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) and applies RFC-4180
 * CSV quoting so commas, quotes, and newlines are preserved safely.
 */
export function sanitizeSpreadsheetText(value: string): string {
  const normalized = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  return /^[=+\-@\t\r]/.test(normalized) ? `'${normalized}` : normalized
}

export function escapeCsvField(value: string): string {
  const safe = sanitizeSpreadsheetText(value)
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export function serializeDtrCsv(
  report: DtrReportData,
  timeFormat: '12-hour' | '24-hour' = '12-hour',
): string {
  const { header, rows, periodSummary } = report
  const metaRows = [
    ['TimeInamo', header.reportTitle],
    ['Name', header.profileName],
    ...(header.companyName ? [['Organization', header.companyName]] : []),
    ...(header.department ? [['Department', header.department]] : []),
    ['Reporting Period', `${header.periodStart} to ${header.periodEnd}`],
    ['Generated', formatInstant(header.generatedAtIso, header.timezone, timeFormat)],
    ['Time Zone', header.timezone],
    ['Note', REPORT_INTEGRITY_NOTE],
    [],
  ]

  const columns = [
    'Work Date',
    'Day of Week',
    'Time In',
    'Time Out',
    'Total Elapsed',
    'Unpaid Break',
    'Credited Hours',
    'Entry Source',
    'Status',
    'Remarks',
  ]

  const dataRows = rows.map((row) => [
    row.workDate,
    row.dayOfWeek,
    formatTimeInZone(row.timeInIso, header.timezone, timeFormat),
    row.timeOutIso
      ? formatTimeInZone(row.timeOutIso, header.timezone, timeFormat)
      : 'In progress (not recorded)',
    row.status === 'Completed' ? formatCreditedHoursMinutes(row.elapsedMilliseconds) : '—',
    row.status === 'Completed' ? formatCreditedHoursMinutes(row.breakMilliseconds) : '—',
    row.status === 'Completed' ? formatCreditedHoursMinutes(row.creditedMilliseconds) : '—',
    row.entrySource,
    row.status,
    row.remarks,
  ])

  const summaryRows = [
    [],
    ['Period Summary'],
    ['Recorded Workdays', String(periodSummary.recordedWorkdays)],
    ['Completed Sessions', String(periodSummary.completedSessions)],
    ['Total Elapsed', formatCreditedHoursMinutes(periodSummary.totalElapsedMilliseconds)],
    ['Total Unpaid Break', formatCreditedHoursMinutes(periodSummary.totalBreakMilliseconds)],
    ['Total Credited Hours', formatCreditedHoursMinutes(periodSummary.totalCreditedMilliseconds)],
  ]

  const allRows = [...metaRows, columns, ...dataRows, ...summaryRows]
  return `\uFEFF${allRows.map((r) => r.map(escapeCsvField).join(',')).join('\r\n')}`
}

export function serializeAccomplishmentCsv(
  report: AccomplishmentReportData,
  timeFormat: '12-hour' | '24-hour' = '12-hour',
): string {
  const { header, days, summary } = report
  const metaRows = [
    ['TimeInamo', header.reportTitle],
    ['Name', header.profileName],
    ...(header.companyName ? [['Organization', header.companyName]] : []),
    ...(header.department ? [['Department', header.department]] : []),
    ['Reporting Period', `${header.periodStart} to ${header.periodEnd}`],
    ['Generated', formatInstant(header.generatedAtIso, header.timezone, timeFormat)],
    ['Note', REPORT_INTEGRITY_NOTE],
    [],
  ]

  const columns = [
    'Date',
    'Day of Week',
    'Category',
    'Activity Title',
    'Description',
    'Notes',
    'Credited Attendance Hours',
  ]

  const dataRows: string[][] = []
  for (const day of days) {
    const hoursLabel = day.hasAttendanceRecord
      ? formatCreditedHoursMinutes(day.creditedAttendanceMilliseconds)
      : 'Not recorded'
    if (day.entries.length === 0) {
      dataRows.push([day.date, day.dayOfWeek, '', 'No journal entry recorded', '', '', hoursLabel])
    } else {
      day.entries.forEach(({ log }, index) => {
        dataRows.push([
          day.date,
          day.dayOfWeek,
          log.category ?? '',
          log.title,
          log.description,
          log.notes,
          index === 0 ? hoursLabel : '',
        ])
      })
    }
  }

  const summaryRows = [
    [],
    ['Summary'],
    ['Days with Journal Entries', String(summary.daysWithJournalEntries)],
    ['Total Activities', String(summary.totalActivities)],
    [
      'Completed Attendance Hours',
      formatCreditedHoursMinutes(summary.totalCompletedAttendanceMilliseconds),
    ],
  ]

  const allRows = [...metaRows, columns, ...dataRows, ...summaryRows]
  return `\uFEFF${allRows.map((r) => r.map(escapeCsvField).join(',')).join('\r\n')}`
}
