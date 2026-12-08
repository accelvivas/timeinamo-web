import type { AccomplishmentReportData, DtrReportData } from '../types/reports'
import { REPORT_INTEGRITY_NOTE } from '../types/reports'
import { formatCreditedHoursMinutes } from './attendanceAccounting'
import { formatDateKey, formatInstant, formatTimeInZone } from './dateTime'

const PAGE_WIDTH = 612 // US Letter pt
const PAGE_HEIGHT = 792
const MARGIN_X = 44
const TOP_Y = 748
const BOTTOM_Y = 58

export interface PdfLogoImage {
  bytes: Uint8Array
  width: number
  height: number
}

let cachedLogoPromise: Promise<PdfLogoImage | null> | null = null

/**
 * Loads /icons/timeinamo-96.png in the browser, composites it onto a white
 * background, and encodes it as raw JPEG bytes for PDF DCTDecode embedding.
 * Returns null gracefully when running outside a browser or if unavailable.
 */
export function loadPdfLogoJpeg(): Promise<PdfLogoImage | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null)
  }
  if (cachedLogoPromise) return cachedLogoPromise

  cachedLogoPromise = new Promise<PdfLogoImage | null>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const size = 96
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(null)
          return
        }
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, size, size)
        ctx.drawImage(img, 0, 0, size, size)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92)
        const base64 = dataUrl.split(',')[1]
        if (!base64) {
          resolve(null)
          return
        }
        const binary = atob(base64)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i += 1) {
          bytes[i] = binary.charCodeAt(i)
        }
        resolve({ bytes, width: size, height: size })
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = '/icons/timeinamo-96.png'
  })

  return cachedLogoPromise
}

function toPdfSafeAscii(text: string): string {
  return text
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function wrapText(text: string, maxChars: number): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const paragraphs = cleaned.split('\n')
  const lines: string[] = []
  for (const paragraph of paragraphs) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    const words = paragraph.split(/\s+/)
    let current = ''
    for (const word of words) {
      if (!current) {
        current = word
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`
      } else {
        lines.push(current)
        current = word
      }
    }
    if (current) lines.push(current)
  }
  return lines.length ? lines : ['']
}

class SimplePdfDocument {
  private pages: string[][] = [[]]
  private cursorY = TOP_Y
  private readonly logo?: PdfLogoImage

  constructor(logo?: PdfLogoImage | null) {
    if (logo && logo.bytes.length > 0) {
      this.logo = logo
    }
  }

  private currentStream(): string[] {
    return this.pages[this.pages.length - 1]
  }

  addHeaderWithLogo(brandName: string, title: string) {
    if (!this.logo) {
      this.addLine(brandName, { size: 11, bold: true, gap: 16 })
      this.addLine(title, { size: 17, bold: true, gap: 22 })
      return
    }
    const logoSize = 30
    const logoY = this.cursorY - logoSize + 9
    this.currentStream().push(
      `q ${logoSize} 0 0 ${logoSize} ${MARGIN_X} ${logoY} cm /Im1 Do Q`,
    )
    const textX = MARGIN_X + logoSize + 10
    this.addLine(brandName, { size: 10.5, bold: true, x: textX, gap: 15 })
    this.addLine(title, { size: 17, bold: true, x: textX, gap: 24 })
  }

  ensureSpace(requiredHeight: number) {
    if (this.cursorY - requiredHeight < BOTTOM_Y) {
      this.pages.push([])
      this.cursorY = TOP_Y
    }
  }

  addLine(text: string, options: { size?: number; bold?: boolean; x?: number; gap?: number } = {}) {
    const size = options.size ?? 10
    const font = options.bold ? '/F2' : '/F1'
    const x = options.x ?? MARGIN_X
    const gap = options.gap ?? size + 4
    this.ensureSpace(gap)
    this.currentStream().push(
      `BT ${font} ${size} Tf ${x} ${this.cursorY} Td (${toPdfSafeAscii(text)}) Tj ET`,
    )
    this.cursorY -= gap
  }

  addWrapped(text: string, options: { size?: number; bold?: boolean; x?: number; maxChars?: number } = {}) {
    const size = options.size ?? 10
    const maxChars = options.maxChars ?? 92
    for (const line of wrapText(text, maxChars)) {
      this.addLine(line, { size, bold: options.bold, x: options.x, gap: size + 4 })
    }
  }

  addRule() {
    this.ensureSpace(12)
    this.currentStream().push(
      `0.8 0.84 0.87 RG 0.7 w ${MARGIN_X} ${this.cursorY} m ${PAGE_WIDTH - MARGIN_X} ${this.cursorY} l S`,
    )
    this.cursorY -= 12
  }

  addSpacer(height = 8) {
    this.cursorY -= height
  }

  toUint8Array(): Uint8Array {
    // Append page numbers and integrity note footer to every page.
    const totalPages = this.pages.length
    this.pages.forEach((stream, index) => {
      stream.push(
        `BT /F1 8 Tf ${MARGIN_X} 34 Td (${toPdfSafeAscii(REPORT_INTEGRITY_NOTE)}) Tj ET`,
      )
      stream.push(
        `BT /F1 8 Tf ${PAGE_WIDTH - MARGIN_X - 58} 34 Td (Page ${index + 1} of ${totalPages}) Tj ET`,
      )
    })

    // Objects: 1=Catalog, 2=Pages, 3=Helvetica, 4=Helvetica-Bold,
    // optional 5=Logo Image XObject, then pairs of (Page, Content).
    const encoder = new TextEncoder()
    const objects: Uint8Array[] = []
    const pageObjectIds: number[] = []
    const hasLogo = Boolean(this.logo)
    const logoObjectId = 5
    let nextId = hasLogo ? 6 : 5

    for (let i = 0; i < this.pages.length; i += 1) {
      pageObjectIds.push(nextId)
      nextId += 2
    }

    objects.push(encoder.encode(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`))
    objects.push(
      encoder.encode(
        `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`,
      ),
    )
    objects.push(
      encoder.encode(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`),
    )
    objects.push(
      encoder.encode(
        `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`,
      ),
    )

    if (this.logo) {
      const imgHeader = encoder.encode(
        `${logoObjectId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${this.logo.width} /Height ${this.logo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${this.logo.bytes.length} >>\nstream\n`,
      )
      const imgFooter = encoder.encode(`\nendstream\nendobj\n`)
      const imgObj = new Uint8Array(imgHeader.length + this.logo.bytes.length + imgFooter.length)
      imgObj.set(imgHeader, 0)
      imgObj.set(this.logo.bytes, imgHeader.length)
      imgObj.set(imgFooter, imgHeader.length + this.logo.bytes.length)
      objects.push(imgObj)
    }

    const xObjectResource = hasLogo ? ` /XObject << /Im1 ${logoObjectId} 0 R >>` : ''

    this.pages.forEach((streamLines, index) => {
      const pageId = pageObjectIds[index]
      const contentId = pageId + 1
      const streamBody = streamLines.join('\n')
      const byteLength = encoder.encode(streamBody).length
      objects.push(
        encoder.encode(
          `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xObjectResource} >> /Contents ${contentId} 0 R >>\nendobj\n`,
        ),
      )
      objects.push(
        encoder.encode(
          `${contentId} 0 obj\n<< /Length ${byteLength} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
        ),
      )
    })

    const headerBytes = encoder.encode('%PDF-1.4\n')
    const binaryParts: Uint8Array[] = [headerBytes]
    const offsets: number[] = [0]
    let currentOffset = headerBytes.length

    for (const objBytes of objects) {
      offsets.push(currentOffset)
      binaryParts.push(objBytes)
      currentOffset += objBytes.length
    }

    const xrefOffset = currentOffset
    const xrefLines = [`xref\n0 ${offsets.length}\n`, '0000000000 65535 f \n']
    for (let i = 1; i < offsets.length; i += 1) {
      xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`)
    }
    const trailer = `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
    binaryParts.push(encoder.encode(xrefLines.join('') + trailer))

    const totalSize = binaryParts.reduce((sum, part) => sum + part.length, 0)
    const output = new Uint8Array(totalSize)
    let cursor = 0
    for (const part of binaryParts) {
      output.set(part, cursor)
      cursor += part.length
    }
    return output
  }
}

export function buildDtrPdfBytes(
  report: DtrReportData,
  timeFormat: '12-hour' | '24-hour' = '12-hour',
  logo?: PdfLogoImage | null,
): Uint8Array {
  const doc = new SimplePdfDocument(logo)
  const { header, rows, periodSummary, ojtProgress } = report

  doc.addHeaderWithLogo('TimeInamo', header.reportTitle)
  doc.addLine(`Name: ${header.profileName}`, { size: 10 })
  if (header.companyName) doc.addLine(`Organization: ${header.companyName}`, { size: 10 })
  if (header.department) doc.addLine(`Department: ${header.department}`, { size: 10 })
  doc.addLine(
    `Reporting Period: ${formatDateKey(header.periodStart)} to ${formatDateKey(header.periodEnd)}`,
    { size: 10 },
  )
  doc.addLine(
    `Generated: ${formatInstant(header.generatedAtIso, header.timezone, timeFormat)} (${header.timezone})`,
    { size: 9, gap: 16 },
  )
  doc.addRule()

  doc.addLine('ATTENDANCE RECORDS', { size: 10, bold: true, gap: 16 })
  if (rows.length === 0) {
    doc.addLine('No records found for the selected period.', { size: 10 })
  } else {
    for (const row of rows) {
      const timeIn = formatTimeInZone(row.timeInIso, header.timezone, timeFormat)
      const timeOut = row.timeOutIso
        ? formatTimeInZone(row.timeOutIso, header.timezone, timeFormat)
        : 'In progress'
      const credited =
        row.status === 'Completed' ? formatCreditedHoursMinutes(row.creditedMilliseconds) : 'Excluded'
      const brk =
        row.status === 'Completed' ? formatCreditedHoursMinutes(row.breakMilliseconds) : '-'
      const elapsed =
        row.status === 'Completed' ? formatCreditedHoursMinutes(row.elapsedMilliseconds) : '-'
      doc.addLine(
        `${row.workDate} (${row.dayOfWeek.slice(0, 3)})  |  ${timeIn} - ${timeOut}  |  Elapsed: ${elapsed}  |  Break: ${brk}  |  Credited: ${credited}`,
        { size: 8.5, bold: true, gap: 12 },
      )
      doc.addWrapped(
        `Source: ${row.entrySource}  |  Status: ${row.status}${row.remarks ? `  |  ${row.remarks}` : ''}`,
        { size: 8, x: MARGIN_X + 8, maxChars: 100 },
      )
      doc.addSpacer(3)
    }
  }

  doc.addSpacer(6)
  doc.addRule()
  doc.addLine('PERIOD SUMMARY', { size: 10, bold: true, gap: 15 })
  doc.addLine(
    `Recorded Workdays: ${periodSummary.recordedWorkdays}   |   Completed Sessions: ${periodSummary.completedSessions}   |   Unfinished (Excluded): ${periodSummary.unfinishedSessions}`,
    { size: 9.5 },
  )
  doc.addLine(
    `Total Elapsed: ${formatCreditedHoursMinutes(periodSummary.totalElapsedMilliseconds)}   |   Unpaid Break: ${formatCreditedHoursMinutes(periodSummary.totalBreakMilliseconds)}   |   Credited: ${formatCreditedHoursMinutes(periodSummary.totalCreditedMilliseconds)}`,
    { size: 9.5, bold: true, gap: 16 },
  )

  doc.addLine('OVERALL OJT PROGRESS (ALL-TIME)', { size: 10, bold: true, gap: 15 })
  doc.addLine(
    `Required Hours: ${ojtProgress.hasTarget ? `${ojtProgress.requiredHours}h` : 'Not configured'}   |   Overall Credited: ${formatCreditedHoursMinutes(ojtProgress.overallCreditedMilliseconds)}   |   Remaining: ${ojtProgress.hasTarget ? formatCreditedHoursMinutes(ojtProgress.remainingMilliseconds) : 'N/A'}`,
    { size: 9.5, gap: 22 },
  )

  doc.addLine('Prepared by (Manual signature): ___________________________   Date: ______________', {
    size: 9,
    gap: 18,
  })
  doc.addLine('Reviewed by (Manual completion): __________________________   Date: ______________', {
    size: 9,
  })

  return doc.toUint8Array()
}

export function buildAccomplishmentPdfBytes(
  report: AccomplishmentReportData,
  timeFormat: '12-hour' | '24-hour' = '12-hour',
  logo?: PdfLogoImage | null,
): Uint8Array {
  const doc = new SimplePdfDocument(logo)
  const { header, days, summary } = report

  doc.addHeaderWithLogo('TimeInamo', header.reportTitle)
  doc.addLine(`Name: ${header.profileName}`, { size: 10 })
  if (header.companyName) doc.addLine(`Organization: ${header.companyName}`, { size: 10 })
  if (header.department) doc.addLine(`Department: ${header.department}`, { size: 10 })
  doc.addLine(
    `Reporting Period: ${formatDateKey(header.periodStart)} to ${formatDateKey(header.periodEnd)}`,
    { size: 10 },
  )
  doc.addLine(
    `Generated: ${formatInstant(header.generatedAtIso, header.timezone, timeFormat)} (${header.timezone})`,
    { size: 9, gap: 16 },
  )
  doc.addRule()

  if (days.length === 0) {
    doc.addLine('No records found for the selected period.', { size: 10 })
  } else {
    for (const day of days) {
      const hoursLabel = day.hasAttendanceRecord
        ? formatCreditedHoursMinutes(day.creditedAttendanceMilliseconds)
        : 'Not recorded'
      doc.addLine(
        `${formatDateKey(day.date)} (${day.dayOfWeek})  |  Credited Attendance: ${hoursLabel}`,
        { size: 10, bold: true, gap: 15 },
      )
      if (day.entries.length === 0) {
        doc.addLine('No journal entry recorded.', { size: 9, x: MARGIN_X + 10, gap: 14 })
      } else {
        for (const { log } of day.entries) {
          const titleWithCategory = log.category ? `[${log.category}] ${log.title}` : log.title
          doc.addWrapped(`- ${titleWithCategory}`, { size: 9.5, bold: true, x: MARGIN_X + 10, maxChars: 90 })
          if (log.description.trim()) {
            doc.addWrapped(log.description, { size: 9, x: MARGIN_X + 18, maxChars: 88 })
          }
          if (log.notes.trim()) {
            doc.addWrapped(`Notes: ${log.notes}`, { size: 8.5, x: MARGIN_X + 18, maxChars: 88 })
          }
          doc.addSpacer(4)
        }
      }
      doc.addSpacer(4)
    }
  }

  doc.addRule()
  doc.addLine('REPORT SUMMARY', { size: 10, bold: true, gap: 15 })
  doc.addLine(
    `Days with Journal Entries: ${summary.daysWithJournalEntries}   |   Recorded Activities: ${summary.totalActivities}   |   Completed Attendance Hours: ${formatCreditedHoursMinutes(summary.totalCompletedAttendanceMilliseconds)}`,
    { size: 9.5, gap: 22 },
  )
  doc.addLine('Prepared by (Manual signature): ___________________________   Date: ______________', {
    size: 9,
    gap: 18,
  })
  doc.addLine('Reviewed by (Manual completion): __________________________   Date: ______________', {
    size: 9,
  })

  return doc.toUint8Array()
}
