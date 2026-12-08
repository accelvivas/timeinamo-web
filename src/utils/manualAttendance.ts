import type { AttendanceSession, EntityId, ISODate } from '../types/domain'
import { getLocalDateKey, parseInstant, zonedLocalInputToUtcIso } from './dateTime'
import { isValidIsoDate } from './journalValidation'
import { roundToSummaryMinutes, selectSessionDurations } from './sessionDuration'

export const MAX_MANUAL_DESCRIPTION_LENGTH = 300
export const MAX_MANUAL_NOTES_LENGTH = 1000
export const MAX_MANUAL_SESSION_HOURS = 24

export interface ManualAttendanceDraftInput {
  workDate: ISODate
  timeIn: string // HH:MM
  endDate: ISODate
  timeOut: string // HH:MM
  breakMinutes: number
  workDescription: string
  notes: string
  timezone: string
  now?: number
}

export interface ValidatedManualAttendance {
  valid: true
  workDate: ISODate
  timeInIso: string
  timeOutIso: string
  timeInMs: number
  timeOutMs: number
  breakMinutes: number
  creditedMinutes: number
  workDescription?: string
  notes?: string
  durations: ReturnType<typeof selectSessionDurations>
}

export interface InvalidManualAttendance {
  valid: false
  errors: string[]
}

export type ManualAttendanceValidationResult = ValidatedManualAttendance | InvalidManualAttendance

export function validateManualAttendanceInput(
  input: ManualAttendanceDraftInput,
): ManualAttendanceValidationResult {
  const errors: string[] = []
  const now = input.now ?? Date.now()
  const todayKey = getLocalDateKey(now, input.timezone)

  if (!isValidIsoDate(input.workDate)) {
    errors.push('Select a valid work date.')
  } else if (input.workDate > todayKey) {
    errors.push('Future dates cannot be recorded as past attendance.')
  }

  if (!isValidIsoDate(input.endDate)) {
    errors.push('Select a valid Time Out date.')
  } else if (isValidIsoDate(input.workDate) && input.endDate < input.workDate) {
    errors.push('Time Out date cannot be earlier than the work date.')
  }

  const timeInIso = isValidIsoDate(input.workDate)
    ? zonedLocalInputToUtcIso(`${input.workDate}T${input.timeIn}`, input.timezone)
    : null
  const timeOutIso = isValidIsoDate(input.endDate)
    ? zonedLocalInputToUtcIso(`${input.endDate}T${input.timeOut}`, input.timezone)
    : null

  if (!timeInIso) {
    errors.push('Enter a valid Time In in your configured time zone.')
  }
  if (!timeOutIso) {
    errors.push('Enter a valid Time Out in your configured time zone.')
  }

  const timeInMs = timeInIso ? parseInstant(timeInIso) : null
  const timeOutMs = timeOutIso ? parseInstant(timeOutIso) : null

  if (timeInMs !== null && timeInMs > now) {
    errors.push('Time In cannot be in the future.')
  }
  if (timeOutMs !== null && timeOutMs > now) {
    errors.push('Time Out cannot be in the future.')
  }

  if (timeInMs !== null && timeOutMs !== null) {
    if (timeOutMs <= timeInMs) {
      errors.push('Time Out must be later than Time In.')
    } else if (timeOutMs - timeInMs > MAX_MANUAL_SESSION_HOURS * 3600_000) {
      errors.push(
        `A single session cannot exceed ${MAX_MANUAL_SESSION_HOURS} hours. Split multi-day work into separate sessions.`,
      )
    }
  }

  if (!Number.isInteger(input.breakMinutes) || input.breakMinutes < 0) {
    errors.push('Unpaid break must be a whole number of 0 or more minutes.')
  } else if (timeInMs !== null && timeOutMs !== null && timeOutMs > timeInMs) {
    const grossMs = timeOutMs - timeInMs
    if (input.breakMinutes * 60_000 > grossMs) {
      errors.push('Unpaid break duration cannot exceed the total elapsed session duration.')
    }
  }

  const trimmedDescription = input.workDescription.trim()
  const trimmedNotes = input.notes.trim()
  if (trimmedDescription.length > MAX_MANUAL_DESCRIPTION_LENGTH) {
    errors.push(
      `Activity description must be ${MAX_MANUAL_DESCRIPTION_LENGTH} characters or fewer.`,
    )
  }
  if (trimmedNotes.length > MAX_MANUAL_NOTES_LENGTH) {
    errors.push(`Additional notes must be ${MAX_MANUAL_NOTES_LENGTH} characters or fewer.`)
  }

  if (errors.length > 0 || !timeInIso || !timeOutIso || timeInMs === null || timeOutMs === null) {
    return { valid: false, errors }
  }

  // Compute durations using the exact centralized calculation service.
  const previewSession: AttendanceSession = {
    id: 'preview',
    profileId: 'preview',
    workDate: getLocalDateKey(timeInMs, input.timezone),
    timeIn: timeInIso,
    timeOut: timeOutIso,
    breakMinutes: input.breakMinutes,
    status: 'completed',
    source: 'manual',
    entryMethod: 'manual',
    isAdjusted: false,
    breakDeductionMode: 'configured',
  }

  const durations = selectSessionDurations(previewSession, [], now)
  if (
    durations.hasInvalidTimestamps ||
    durations.grossMilliseconds <= 0 ||
    durations.creditedMilliseconds < 0
  ) {
    return {
      valid: false,
      errors: ['Entered times produce an invalid or negative credited duration.'],
    }
  }

  return {
    valid: true,
    workDate: previewSession.workDate,
    timeInIso,
    timeOutIso,
    timeInMs,
    timeOutMs,
    breakMinutes: input.breakMinutes,
    creditedMinutes: roundToSummaryMinutes(durations.creditedMilliseconds),
    ...(trimmedDescription ? { workDescription: trimmedDescription } : {}),
    ...(trimmedNotes ? { notes: trimmedNotes } : {}),
    durations,
  }
}

/**
 * Checks whether [candidateStartMs, candidateEndMs) overlaps any existing
 * session interval (including active in-progress sessions and cross-midnight shifts).
 */
export function findOverlappingAttendanceSession(
  candidateStartMs: number,
  candidateEndMs: number,
  existingSessions: AttendanceSession[],
  options: { excludeSessionId?: EntityId; now?: number } = {},
): AttendanceSession | null {
  const now = options.now ?? Date.now()

  for (const session of existingSessions) {
    if (options.excludeSessionId && session.id === options.excludeSessionId) {
      continue
    }
    const existingStartMs = parseInstant(session.timeIn)
    if (existingStartMs === null) continue

    const existingEndMs =
      session.status === 'in-progress'
        ? Math.max(existingStartMs, now)
        : session.timeOut
          ? parseInstant(session.timeOut)
          : null
    if (existingEndMs === null || existingEndMs <= existingStartMs) continue

    // Half-open interval overlap: [A, B) intersects [C, D) iff A < D && C < B.
    if (candidateStartMs < existingEndMs && existingStartMs < candidateEndMs) {
      return session
    }
  }

  return null
}
