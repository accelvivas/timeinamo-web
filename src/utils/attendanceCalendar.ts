import type { AttendanceSession, ISODate } from '../types/domain'

export const CALENDAR_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export type CalendarDayStatus = 'completed' | 'active' | 'none'

export interface YearMonth {
  year: number
  month: number // 1..12
}

export interface CalendarGridCell {
  dateKey: ISODate
  dayNumber: number
  inCurrentMonth: boolean
  year: number
  month: number
}

export interface MonthCalendarGrid {
  year: number
  month: number
  monthStartDate: ISODate
  monthEndDate: ISODate
  gridStartDate: ISODate
  gridEndDate: ISODate
  cells: CalendarGridCell[]
}

function toUtcDateKey(date: Date): ISODate {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseDateKeyToYearMonth(dateKey: ISODate): YearMonth {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) {
    const now = new Date()
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 }
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
  }
}

export function shiftYearMonth(year: number, month: number, deltaMonths: number): YearMonth {
  const date = new Date(Date.UTC(year, month - 1 + deltaMonths, 1))
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
  }
}

export function shiftDateKeyDays(dateKey: ISODate, deltaDays: number): ISODate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return dateKey
  const shifted = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays),
  )
  return toUtcDateKey(shifted)
}

export function formatMonthYearHeading(year: number, month: number): string {
  const utcNoon = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0))
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(utcNoon)
}

/**
 * Builds a Sunday–Saturday calendar grid for (year, month) using pure UTC
 * calendar math so host OS time zones never shift dates. Handles leap years
 * and December/January transitions accurately.
 */
export function buildMonthCalendarGrid(year: number, month: number): MonthCalendarGrid {
  const firstOfMonth = new Date(Date.UTC(year, month - 1, 1))
  const lastOfMonth = new Date(Date.UTC(year, month, 0))
  const daysInMonth = lastOfMonth.getUTCDate()
  const leadingEmptyDays = firstOfMonth.getUTCDay() // 0 (Sun) .. 6 (Sat)
  const totalSlots = Math.ceil((leadingEmptyDays + daysInMonth) / 7) * 7

  const cells: CalendarGridCell[] = []
  for (let offset = -leadingEmptyDays; offset < totalSlots - leadingEmptyDays; offset += 1) {
    const cellDate = new Date(Date.UTC(year, month - 1, 1 + offset))
    const cellYear = cellDate.getUTCFullYear()
    const cellMonth = cellDate.getUTCMonth() + 1
    cells.push({
      dateKey: toUtcDateKey(cellDate),
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellYear === year && cellMonth === month,
      year: cellYear,
      month: cellMonth,
    })
  }

  return {
    year,
    month,
    monthStartDate: toUtcDateKey(firstOfMonth),
    monthEndDate: toUtcDateKey(lastOfMonth),
    gridStartDate: cells[0].dateKey,
    gridEndDate: cells[cells.length - 1].dateKey,
    cells,
  }
}

export function deriveDayAttendanceStatus(
  sessions: Pick<AttendanceSession, 'status' | 'isAdjusted'>[],
): { status: CalendarDayStatus; hasAdjusted: boolean } {
  if (sessions.length === 0) {
    return { status: 'none', hasAdjusted: false }
  }
  const hasActive = sessions.some((session) => session.status === 'in-progress')
  const hasCompleted = sessions.some((session) => session.status === 'completed')
  const hasAdjusted = sessions.some((session) => session.isAdjusted)

  if (hasActive) {
    return { status: 'active', hasAdjusted }
  }
  if (hasCompleted) {
    return { status: 'completed', hasAdjusted }
  }
  return { status: 'none', hasAdjusted }
}
