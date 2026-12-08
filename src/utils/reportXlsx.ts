import type { DtrReportData } from '../types/reports'
import { REPORT_INTEGRITY_NOTE } from '../types/reports'
import { formatCreditedHoursMinutes } from './attendanceAccounting'
import { formatInstant, formatTimeInZone } from './dateTime'
import { sanitizeSpreadsheetText } from './reportCsv'

const encoder = new TextEncoder()

// Precomputed IEEE 802.3 CRC-32 table for valid PKZIP archives.
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function createZipArchive(files: Array<{ name: string; content: string }>): Uint8Array {
  const localChunks: Uint8Array[] = []
  const centralChunks: Uint8Array[] = []
  let offset = 0

  for (const file of files) {
    const nameBytes = encoder.encode(file.name)
    const dataBytes = encoder.encode(file.content)
    const checksum = crc32(dataBytes)

    const localHeader = new Uint8Array(30 + nameBytes.length)
    const localView = new DataView(localHeader.buffer)
    localView.setUint32(0, 0x04034b50, true) // Local file header signature
    localView.setUint16(4, 20, true) // Version needed
    localView.setUint16(6, 0x0800, true) // UTF-8 filename flag
    localView.setUint16(8, 0, true) // Compression: store (0)
    localView.setUint16(10, 0, true)
    localView.setUint16(12, 0, true)
    localView.setUint32(14, checksum, true)
    localView.setUint32(18, dataBytes.length, true)
    localView.setUint32(22, dataBytes.length, true)
    localView.setUint16(26, nameBytes.length, true)
    localView.setUint16(28, 0, true)
    localHeader.set(nameBytes, 30)

    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const centralView = new DataView(centralHeader.buffer)
    centralView.setUint32(0, 0x02014b50, true) // Central dir header signature
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, 0, true)
    centralView.setUint16(14, 0, true)
    centralView.setUint32(16, checksum, true)
    centralView.setUint32(20, dataBytes.length, true)
    centralView.setUint32(24, dataBytes.length, true)
    centralView.setUint16(28, nameBytes.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, offset, true)
    centralHeader.set(nameBytes, 46)

    localChunks.push(localHeader, dataBytes)
    centralChunks.push(centralHeader)
    offset += localHeader.length + dataBytes.length
  }

  const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const eocd = new Uint8Array(22)
  const eocdView = new DataView(eocd.buffer)
  eocdView.setUint32(0, 0x06054b50, true)
  eocdView.setUint16(4, 0, true)
  eocdView.setUint16(6, 0, true)
  eocdView.setUint16(8, files.length, true)
  eocdView.setUint16(10, files.length, true)
  eocdView.setUint32(12, centralSize, true)
  eocdView.setUint32(16, offset, true)
  eocdView.setUint16(20, 0, true)

  const totalLength = offset + centralSize + eocd.length
  const output = new Uint8Array(totalLength)
  let cursor = 0
  for (const chunk of [...localChunks, ...centralChunks, eocd]) {
    output.set(chunk, cursor)
    cursor += chunk.length
  }
  return output
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function columnLetter(index: number): string {
  let n = index
  let label = ''
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label
    n = Math.floor(n / 26) - 1
  }
  return label
}

function buildWorksheetXml(rows: Array<Array<string | number>>, colWidths: number[]): string {
  const colsXml = colWidths
    .map((width, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${width}" customWidth="1"/>`)
    .join('')

  const rowsXml = rows
    .map((row, rowIdx) => {
      const styleAttr = rowIdx === 0 ? ' s="1"' : ''
      const cellsXml = row
        .map((cell, colIdx) => {
          const ref = `${columnLetter(colIdx)}${rowIdx + 1}`
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<c r="${ref}"${styleAttr}><v>${cell}</v></c>`
          }
          const safeText = escapeXml(sanitizeSpreadsheetText(String(cell)))
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${safeText}</t></is></c>`
        })
        .join('')
      return `<row r="${rowIdx + 1}">${cellsXml}</row>`
    })
    .join('')

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`
}

/**
 * Generates a genuine 3-sheet OpenXML (.xlsx) Excel workbook locally in the
 * browser without macros, external connections, or third-party dependencies.
 */
export function buildDtrXlsxBytes(
  report: DtrReportData,
  timeFormat: '12-hour' | '24-hour' = '12-hour',
): Uint8Array {
  const { header, rows, periodSummary, ojtProgress } = report

  const sheet1Rows: Array<Array<string | number>> = [
    [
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
    ],
    ...rows.map((row) => [
      row.workDate,
      row.dayOfWeek,
      formatTimeInZone(row.timeInIso, header.timezone, timeFormat),
      row.timeOutIso
        ? formatTimeInZone(row.timeOutIso, header.timezone, timeFormat)
        : 'In progress',
      row.status === 'Completed' ? formatCreditedHoursMinutes(row.elapsedMilliseconds) : '—',
      row.status === 'Completed' ? formatCreditedHoursMinutes(row.breakMilliseconds) : '—',
      row.status === 'Completed' ? formatCreditedHoursMinutes(row.creditedMilliseconds) : '—',
      row.entrySource,
      row.status,
      row.remarks,
    ]),
  ]

  const sheet2Rows: Array<Array<string | number>> = [
    ['Metric', 'Value'],
    ['Reporting Period', `${header.periodStart} to ${header.periodEnd}`],
    ['Recorded Workdays (Period)', periodSummary.recordedWorkdays],
    ['Completed Sessions (Period)', periodSummary.completedSessions],
    ['Unfinished Sessions (Excluded)', periodSummary.unfinishedSessions],
    ['Total Elapsed (Period)', formatCreditedHoursMinutes(periodSummary.totalElapsedMilliseconds)],
    ['Total Unpaid Break (Period)', formatCreditedHoursMinutes(periodSummary.totalBreakMilliseconds)],
    ['Total Credited Hours (Period)', formatCreditedHoursMinutes(periodSummary.totalCreditedMilliseconds)],
    ['', ''],
    ['Required OJT Hours (All-Time)', ojtProgress.hasTarget ? `${ojtProgress.requiredHours}h` : 'Not configured'],
    ['Overall Credited Hours (All-Time)', formatCreditedHoursMinutes(ojtProgress.overallCreditedMilliseconds)],
    [
      'Remaining Required Hours',
      ojtProgress.hasTarget ? formatCreditedHoursMinutes(ojtProgress.remainingMilliseconds) : '—',
    ],
  ]

  const sheet3Rows: Array<Array<string | number>> = [
    ['Field', 'Detail'],
    ['Application', 'TimeInamo Web'],
    ['Report Type', header.reportTitle],
    ['Name', header.profileName],
    ['Organization', header.companyName ?? 'Not specified'],
    ['Department', header.department ?? 'Not specified'],
    ['Generated At', formatInstant(header.generatedAtIso, header.timezone, timeFormat)],
    ['Time Zone', header.timezone],
    ['Calculation Formula', 'Credited Working Duration = Total Elapsed Duration - Applicable Unpaid Break Duration'],
    ['Integrity Note', REPORT_INTEGRITY_NOTE],
  ]

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Attendance Records" sheetId="1" r:id="rId1"/>
    <sheet name="Summary" sheetId="2" r:id="rId2"/>
    <sheet name="Report Information" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF115E59"/><name val="Calibri"/></font>
  </fonts>
  <fills count="2">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0FDFA"/></patternFill></fill>
  </fills>
  <borders count="1"><border/></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`

  return createZipArchive([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: stylesXml },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: buildWorksheetXml(sheet1Rows, [14, 14, 12, 14, 14, 14, 15, 14, 16, 32]),
    },
    {
      name: 'xl/worksheets/sheet2.xml',
      content: buildWorksheetXml(sheet2Rows, [34, 28]),
    },
    {
      name: 'xl/worksheets/sheet3.xml',
      content: buildWorksheetXml(sheet3Rows, [24, 68]),
    },
  ])
}

export function triggerBinaryDownload(filename: string, bytes: Uint8Array, mimeType: string) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
