import type { AttendanceHistoryItem } from '../services/attendanceHistoryService'
import { formatDurationHuman } from './attendanceCorrection'
import { formatInstant, spansMultipleLocalDates } from './dateTime'

export interface AttendanceExportOptions {
  profileName: string
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
  exportedAt?: string
}

export const LOCAL_AUDIT_DISCLAIMER =
  'Personal attendance record exported from local browser storage. User-controlled; not employer-verified or tamper-proof.'

function escapeCsvCell(value: string): string {
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[",\r\n]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`
  }
  return safeValue
}

export function buildAttendanceCsv(
  items: AttendanceHistoryItem[],
  options: AttendanceExportOptions,
): string {
  const headers = [
    'Work Date',
    'Time In',
    'Time Out',
    'Overnight Shift',
    'Entry Source',
    'Break Method',
    'Break Duration',
    'Credited Duration',
    'Status',
    'Adjusted',
    'Correction Count',
    'Latest Correction Reason',
    'Latest Corrected At',
    'Review Notes',
  ]

  const rows = items.map((item) => {
    const { session, durations, correctionCount, latestCorrection, anomalyReasons } = item
    const timeInDisplay = formatInstant(session.timeIn, options.timezone, options.timeFormat)
    const timeOutDisplay = session.timeOut
      ? formatInstant(session.timeOut, options.timezone, options.timeFormat)
      : 'In progress (no Time Out)'
    const overnight = spansMultipleLocalDates(session.timeIn, session.timeOut, options.timezone)
      ? 'Yes'
      : 'No'
    const entrySource =
      (session.entryMethod ?? session.source) === 'manual' ? 'Manual Entry' : 'Local Timer'
    const breakMethod =
      (session.breakDeductionMode ?? 'tracked') === 'configured'
        ? `Configured (${session.breakMinutes}m)`
        : `Tracked (${item.breaks.length})`
    const statusLabel = session.status === 'completed' ? 'Completed' : 'In progress'
    const adjustedLabel = session.isAdjusted ? 'Yes (Adjusted)' : 'No'
    const latestCorrectedAt = latestCorrection
      ? formatInstant(latestCorrection.correctedAt, options.timezone, options.timeFormat)
      : ''

    return [
      session.workDate,
      timeInDisplay,
      timeOutDisplay,
      overnight,
      entrySource,
      breakMethod,
      formatDurationHuman(durations.unpaidBreakMilliseconds),
      formatDurationHuman(durations.creditedMilliseconds),
      statusLabel,
      adjustedLabel,
      String(correctionCount),
      latestCorrection?.reason ?? '',
      latestCorrectedAt,
      anomalyReasons.join(' '),
    ].map(escapeCsvCell)
  })

  const commentLine = `# ${LOCAL_AUDIT_DISCLAIMER} | Profile: ${options.profileName} | Time zone: ${options.timezone}`
  return [commentLine, headers.map(escapeCsvCell).join(','), ...rows.map((row) => row.join(','))].join(
    '\r\n',
  )
}

export function buildAttendanceJsonReport(
  items: AttendanceHistoryItem[],
  options: AttendanceExportOptions,
) {
  const exportedAt = options.exportedAt ?? new Date().toISOString()
  return {
    metadata: {
      profileName: options.profileName,
      timezone: options.timezone,
      exportedAt,
      sessionCount: items.length,
      adjustedSessionCount: items.filter((item) => item.session.isAdjusted).length,
      disclaimer: LOCAL_AUDIT_DISCLAIMER,
    },
    sessions: items.map((item) => {
      const { session, durations, correctionCount, latestCorrection, anomalyReasons } = item
      return {
        id: session.id,
        workDate: session.workDate,
        timeInUtc: session.timeIn,
        timeInLocal: formatInstant(session.timeIn, options.timezone, options.timeFormat),
        timeOutUtc: session.timeOut ?? null,
        timeOutLocal: session.timeOut
          ? formatInstant(session.timeOut, options.timezone, options.timeFormat)
          : null,
        isOvernight: spansMultipleLocalDates(session.timeIn, session.timeOut, options.timezone),
        entryMethod: session.entryMethod ?? session.source,
        status: session.status,
        breakDeductionMode: session.breakDeductionMode ?? 'tracked',
        breakMinutes: session.breakMinutes,
        grossMilliseconds: durations.grossMilliseconds,
        unpaidBreakMilliseconds: durations.unpaidBreakMilliseconds,
        creditedMilliseconds: durations.creditedMilliseconds,
        isAdjusted: session.isAdjusted,
        adjustedMarker: session.isAdjusted ? 'ADJUSTED' : 'ORIGINAL',
        correctionCount,
        latestCorrectionReason: latestCorrection?.reason ?? null,
        latestCorrectedAtUtc: latestCorrection?.correctedAt ?? null,
        anomalyReasons,
      }
    }),
  }
}

export function triggerTextDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
