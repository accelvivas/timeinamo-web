import type { AttendanceSession, BreakEvent } from '../types/domain'
import { parseInstant } from './dateTime'

export const DURATION_ROUNDING_POLICY = {
  liveClock: 'floor-to-whole-second',
  summarizedMinutes: 'nearest-minute-half-up',
} as const
export const UNUSUAL_SESSION_THRESHOLD_MS = 16 * 60 * 60 * 1000

export interface SessionDurationSelection {
  grossMilliseconds: number
  unpaidBreakMilliseconds: number
  paidBreakMilliseconds: number
  creditedMilliseconds: number
  hasInvalidTimestamps: boolean
}

export function selectSessionDurations(
  session: AttendanceSession,
  breakEvents: BreakEvent[],
  now = Date.now(),
): SessionDurationSelection {
  const start = parseInstant(session.timeIn)
  const end = session.status === 'completed' ? parseInstant(session.timeOut ?? '') : now
  if (start === null || end === null || !Number.isFinite(now) || end < start) {
    return {
      grossMilliseconds: 0,
      unpaidBreakMilliseconds: 0,
      paidBreakMilliseconds: 0,
      creditedMilliseconds: 0,
      hasInvalidTimestamps: true,
    }
  }

  const grossMilliseconds = end - start
  let hasInvalidTimestamps = false
  let unpaidBreakMilliseconds = 0
  let paidBreakMilliseconds = 0

  if ((session.breakDeductionMode ?? 'tracked') === 'configured') {
    unpaidBreakMilliseconds = Math.min(grossMilliseconds, Math.max(0, session.breakMinutes) * 60_000)
  } else {
    for (const event of breakEvents) {
      const breakStart = parseInstant(event.startTime)
      const breakEnd =
        event.status === 'open' && session.status === 'in-progress'
          ? end
          : parseInstant(event.endTime ?? '')
      if (breakStart === null || breakEnd === null || breakEnd < breakStart) {
        hasInvalidTimestamps = true
        continue
      }
      const clampedStart = Math.max(start, breakStart)
      const clampedEnd = Math.min(end, breakEnd)
      if (clampedEnd < clampedStart) {
        hasInvalidTimestamps = true
        continue
      }
      const duration = clampedEnd - clampedStart
      if (event.breakType === 'paid') {
        paidBreakMilliseconds += duration
      } else {
        unpaidBreakMilliseconds += duration
      }
    }
    unpaidBreakMilliseconds = Math.min(grossMilliseconds, unpaidBreakMilliseconds)
    paidBreakMilliseconds = Math.min(grossMilliseconds, paidBreakMilliseconds)
  }

  return {
    grossMilliseconds,
    unpaidBreakMilliseconds,
    paidBreakMilliseconds,
    creditedMilliseconds: Math.max(0, grossMilliseconds - unpaidBreakMilliseconds),
    hasInvalidTimestamps,
  }
}

export function roundToSummaryMinutes(milliseconds: number) {
  return Math.max(0, Math.round(milliseconds / 60_000))
}
