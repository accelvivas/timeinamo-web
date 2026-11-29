import type { AttendanceSession } from '../types/domain'
import { parseInstant } from './dateTime'

export interface DurationSelection {
  milliseconds: number
  hasTimestampError: boolean
  isReversed: boolean
}

export function selectDuration(session: AttendanceSession, now = Date.now()): DurationSelection {
  const start = parseInstant(session.timeIn)
  const end = session.status === 'completed' ? parseInstant(session.timeOut ?? '') : now
  if (start === null || end === null || !Number.isFinite(now)) {
    return { milliseconds: 0, hasTimestampError: true, isReversed: false }
  }
  const difference = end - start
  return {
    milliseconds: Math.max(0, difference),
    hasTimestampError: false,
    isReversed: difference < 0,
  }
}

export function formatElapsedDuration(milliseconds: number) {
  const safeMilliseconds = Math.max(0, Number.isFinite(milliseconds) ? milliseconds : 0)
  const totalSeconds = Math.floor(safeMilliseconds / 1000)
  const seconds = totalSeconds % 60
  const totalMinutes = Math.floor(totalSeconds / 60)
  const minutes = totalMinutes % 60
  const hours = Math.floor(totalMinutes / 60)
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
}
