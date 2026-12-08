import type {
  AttendanceCorrection,
  AttendanceCorrectionValues,
  AttendanceSession,
  BreakDeductionMode,
  BreakEvent,
  BreakEventSnapshot,
  BreakEventStatus,
} from '../types/domain'
import { formatDateKey, formatInstant, getLocalDateKey, parseInstant } from './dateTime'
import { roundToSummaryMinutes, selectSessionDurations, UNUSUAL_SESSION_THRESHOLD_MS } from './sessionDuration'

export interface ProposedBreakInput {
  id: string
  startTime: string
  endTime?: string
  status: BreakEventStatus
}

export interface CorrectionProposalInput {
  timeIn: string
  timeOut?: string
  breakMinutes: number
  breakDeductionMode: BreakDeductionMode
  breaks: ProposedBreakInput[]
  reason: string
  timezone: string
}

export interface ValidatedCorrectionPlan {
  valid: true
  updatedSession: AttendanceSession
  updatedBreaks: BreakEvent[]
  previousValues: AttendanceCorrectionValues
  updatedValues: AttendanceCorrectionValues
  durations: ReturnType<typeof selectSessionDurations>
}

export interface InvalidCorrectionPlan {
  valid: false
  errors: string[]
}

export type CorrectionValidationResult = ValidatedCorrectionPlan | InvalidCorrectionPlan

export interface CorrectionDiffItem {
  label: string
  before: string
  after: string
}

export const MIN_CORRECTION_REASON_LENGTH = 3
export const MAX_CORRECTION_REASON_LENGTH = 500

export function getSessionAnomalyReasons(
  session: AttendanceSession,
  breaks: BreakEvent[],
  grossMilliseconds: number,
  timezone: string,
  now = Date.now(),
): string[] {
  const reasons: string[] = []
  const today = getLocalDateKey(now, timezone)
  const startMs = parseInstant(session.timeIn)
  const endMs = session.timeOut ? parseInstant(session.timeOut) : null

  if (startMs === null) {
    reasons.push('Time In timestamp is invalid.')
  }
  if (session.status === 'completed' && (!session.timeOut || endMs === null)) {
    reasons.push('Completed session is missing a valid Time Out.')
  }
  if (startMs !== null && endMs !== null && endMs < startMs) {
    reasons.push('Time Out was recorded earlier than Time In.')
  }
  if (session.status === 'in-progress' && session.workDate !== today) {
    reasons.push('This session continued past its local work date.')
  }
  if (grossMilliseconds > UNUSUAL_SESSION_THRESHOLD_MS) {
    reasons.push('The recorded duration exceeds 16 hours.')
  }
  if (session.reviewFlags?.length) {
    reasons.push('A wall-clock or timestamp discontinuity was detected.')
  }
  if (breaks.some((event) => (event.status === 'closed' && !event.endTime) || Boolean(event.reviewFlags?.length))) {
    reasons.push('One or more breaks have incomplete or unusual timestamps.')
  }
  if (session.status === 'completed' && breaks.some((event) => event.status === 'open')) {
    reasons.push('An open break remains attached to a completed session.')
  }
  return reasons
}

export function isSessionAbnormal(
  session: AttendanceSession,
  breaks: BreakEvent[],
  timezone: string,
  now = Date.now(),
): boolean {
  const durations = selectSessionDurations(session, breaks, now)
  if (durations.hasInvalidTimestamps) return true
  return getSessionAnomalyReasons(session, breaks, durations.grossMilliseconds, timezone, now).length > 0
}

export function canCorrectSession(
  session: AttendanceSession,
  breaks: BreakEvent[],
  timezone: string,
  now = Date.now(),
): boolean {
  return session.status === 'completed' || isSessionAbnormal(session, breaks, timezone, now)
}

export function formatDurationHuman(milliseconds: number): string {
  const minutes = roundToSummaryMinutes(milliseconds)
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (hours === 0) return `${remainingMinutes}m`
  return `${hours}h ${remainingMinutes}m`
}

function toBreakSnapshots(breaks: Pick<BreakEvent, 'id' | 'startTime' | 'endTime' | 'status'>[]): BreakEventSnapshot[] {
  return [...breaks]
    .sort((left, right) => {
      const leftMs = parseInstant(left.startTime) ?? 0
      const rightMs = parseInstant(right.startTime) ?? 0
      return leftMs - rightMs
    })
    .map((event) => ({
      id: event.id,
      startTime: event.startTime,
      ...(event.endTime ? { endTime: event.endTime } : {}),
      status: event.status,
    }))
}

function areBreakSnapshotsEqual(left: BreakEventSnapshot[], right: BreakEventSnapshot[]): boolean {
  if (left.length !== right.length) return false
  return left.every((item, index) => {
    const other = right[index]
    return (
      item.startTime === other.startTime &&
      (item.endTime ?? '') === (other.endTime ?? '') &&
      item.status === other.status
    )
  })
}

export function validateCorrectionProposal(
  session: AttendanceSession,
  currentBreaks: BreakEvent[],
  proposal: CorrectionProposalInput,
  now = Date.now(),
): CorrectionValidationResult {
  const errors: string[] = []
  const trimmedReason = proposal.reason.trim()

  if (trimmedReason.length < MIN_CORRECTION_REASON_LENGTH) {
    errors.push(`Enter a reason of at least ${MIN_CORRECTION_REASON_LENGTH} characters.`)
  } else if (trimmedReason.length > MAX_CORRECTION_REASON_LENGTH) {
    errors.push(`Reason must be ${MAX_CORRECTION_REASON_LENGTH} characters or fewer.`)
  }

  const timeInMs = parseInstant(proposal.timeIn)
  if (timeInMs === null) {
    errors.push('Time In must be a valid date and time in your configured time zone.')
  }

  const hasTimeOut = Boolean(proposal.timeOut && proposal.timeOut.trim().length > 0)
  const timeOutMs = hasTimeOut ? parseInstant(proposal.timeOut!) : null

  if (session.status === 'completed' && !hasTimeOut) {
    errors.push('Time Out is required for a completed session.')
  } else if (hasTimeOut && timeOutMs === null) {
    errors.push('Time Out must be a valid date and time in your configured time zone.')
  }

  if (timeInMs !== null && timeOutMs !== null && timeOutMs <= timeInMs) {
    errors.push('Time Out must be later than Time In.')
  }

  const nextStatus = hasTimeOut ? 'completed' : session.status
  const grossMs = timeInMs !== null && timeOutMs !== null ? timeOutMs - timeInMs : null

  if (grossMs !== null && grossMs < 0) {
    errors.push('Session duration cannot be negative.')
  }

  let normalizedBreakMinutes = 0
  const normalizedBreaks: BreakEvent[] = []

  if (proposal.breakDeductionMode === 'configured') {
    if (!Number.isInteger(proposal.breakMinutes) || proposal.breakMinutes < 0) {
      errors.push('Configured break minutes must be a whole number of 0 or greater.')
    } else {
      normalizedBreakMinutes = proposal.breakMinutes
      if (grossMs !== null && normalizedBreakMinutes * 60_000 > grossMs) {
        errors.push('Configured break minutes cannot exceed the total session duration.')
      }
    }
  } else {
    const parsedBreaks: Array<{ event: BreakEvent; startMs: number; endMs: number | null }> = []

    for (let index = 0; index < proposal.breaks.length; index += 1) {
      const entry = proposal.breaks[index]
      const label = `Break ${index + 1}`
      const startMs = parseInstant(entry.startTime)
      const hasBreakEnd = Boolean(entry.endTime && entry.endTime.trim().length > 0)
      const endMs = hasBreakEnd ? parseInstant(entry.endTime!) : null

      if (startMs === null) {
        errors.push(`${label} must have a valid start time.`)
        continue
      }

      if (nextStatus === 'completed' && !hasBreakEnd) {
        errors.push(`${label} must have an end time when the session is completed.`)
        continue
      }

      if (hasBreakEnd && endMs === null) {
        errors.push(`${label} must have a valid end time.`)
        continue
      }

      if (endMs !== null && endMs <= startMs) {
        errors.push(`${label} end time must be later than its start time.`)
        continue
      }

      if (timeInMs !== null && startMs < timeInMs) {
        errors.push(`${label} cannot start before the session Time In.`)
        continue
      }

      if (timeOutMs !== null && (startMs > timeOutMs || (endMs !== null && endMs > timeOutMs))) {
        errors.push(`${label} cannot extend past the session Time Out.`)
        continue
      }

      parsedBreaks.push({
        startMs,
        endMs,
        event: {
          id: entry.id || crypto.randomUUID(),
          attendanceSessionId: session.id,
          startTime: new Date(startMs).toISOString(),
          ...(endMs !== null ? { endTime: new Date(endMs).toISOString() } : {}),
          status: endMs !== null ? 'closed' : 'open',
          reviewFlags: [],
        },
      })
    }

    parsedBreaks.sort((left, right) => left.startMs - right.startMs)
    let totalTrackedBreakMs = 0
    for (let index = 0; index < parsedBreaks.length; index += 1) {
      const current = parsedBreaks[index]
      if (index > 0) {
        const previous = parsedBreaks[index - 1]
        if (previous.endMs === null || previous.endMs > current.startMs) {
          errors.push('Tracked breaks cannot overlap each other.')
          break
        }
      }
      if (current.endMs !== null) {
        totalTrackedBreakMs += current.endMs - current.startMs
      }
      normalizedBreaks.push(current.event)
    }

    if (grossMs !== null && totalTrackedBreakMs > grossMs) {
      errors.push('Total tracked break time cannot exceed the session duration.')
    }
  }

  if (errors.length > 0 || timeInMs === null) {
    return { valid: false, errors }
  }

  const canonicalTimeIn = new Date(timeInMs).toISOString()
  const canonicalTimeOut = timeOutMs !== null ? new Date(timeOutMs).toISOString() : undefined
  const derivedWorkDate = getLocalDateKey(timeInMs, proposal.timezone)

  const updatedSession: AttendanceSession = {
    ...session,
    workDate: derivedWorkDate,
    timeIn: canonicalTimeIn,
    ...(canonicalTimeOut ? { timeOut: canonicalTimeOut } : {}),
    status: nextStatus,
    breakDeductionMode: proposal.breakDeductionMode,
    breakMinutes: proposal.breakDeductionMode === 'configured' ? normalizedBreakMinutes : 0,
    isAdjusted: true,
    reviewFlags: [],
    reviewedAt: new Date(now).toISOString(),
  }
  if (!canonicalTimeOut) {
    delete updatedSession.timeOut
  }

  const previousMode: BreakDeductionMode = session.breakDeductionMode ?? 'tracked'
  const previousBreakSnapshots = toBreakSnapshots(currentBreaks)
  const updatedBreakSnapshots =
    proposal.breakDeductionMode === 'tracked' ? toBreakSnapshots(normalizedBreaks) : []

  const hasChanges =
    session.workDate !== updatedSession.workDate ||
    session.timeIn !== updatedSession.timeIn ||
    (session.timeOut ?? '') !== (updatedSession.timeOut ?? '') ||
    session.status !== updatedSession.status ||
    previousMode !== proposal.breakDeductionMode ||
    (proposal.breakDeductionMode === 'configured' && session.breakMinutes !== updatedSession.breakMinutes) ||
    (proposal.breakDeductionMode === 'tracked' &&
      !areBreakSnapshotsEqual(previousBreakSnapshots, updatedBreakSnapshots)) ||
    Boolean(session.reviewFlags?.length)

  if (!hasChanges) {
    return { valid: false, errors: ['No changes were made to this session.'] }
  }

  const previousDurations = selectSessionDurations(session, currentBreaks, now)
  const updatedDurations = selectSessionDurations(updatedSession, normalizedBreaks, now)

  if (
    updatedDurations.hasInvalidTimestamps ||
    updatedDurations.grossMilliseconds < 0 ||
    updatedDurations.unpaidBreakMilliseconds < 0 ||
    updatedDurations.creditedMilliseconds < 0
  ) {
    return {
      valid: false,
      errors: ['Proposed timestamps produce an invalid or negative total duration.'],
    }
  }

  const previousValues: AttendanceCorrectionValues = {
    workDate: session.workDate,
    timeIn: session.timeIn,
    ...(session.timeOut ? { timeOut: session.timeOut } : {}),
    breakMinutes: session.breakMinutes,
    status: session.status,
    breakDeductionMode: previousMode,
    breaks: previousBreakSnapshots,
    grossMilliseconds: previousDurations.grossMilliseconds,
    unpaidBreakMilliseconds: previousDurations.unpaidBreakMilliseconds,
    creditedMilliseconds: previousDurations.creditedMilliseconds,
    ...(session.reviewFlags?.length ? { reviewFlags: session.reviewFlags } : {}),
  }

  const updatedValues: AttendanceCorrectionValues = {
    workDate: updatedSession.workDate,
    timeIn: updatedSession.timeIn,
    ...(updatedSession.timeOut ? { timeOut: updatedSession.timeOut } : {}),
    breakMinutes: updatedSession.breakMinutes,
    status: updatedSession.status,
    breakDeductionMode: proposal.breakDeductionMode,
    breaks: updatedBreakSnapshots,
    grossMilliseconds: updatedDurations.grossMilliseconds,
    unpaidBreakMilliseconds: updatedDurations.unpaidBreakMilliseconds,
    creditedMilliseconds: updatedDurations.creditedMilliseconds,
  }

  return {
    valid: true,
    updatedSession,
    updatedBreaks: normalizedBreaks,
    previousValues,
    updatedValues,
    durations: updatedDurations,
  }
}

export function buildCorrectionDiffItems(
  correction: AttendanceCorrection,
  timeZone: string,
  timeFormat?: '12-hour' | '24-hour',
): CorrectionDiffItem[] {
  const { previousValues: prev, updatedValues: next } = correction
  const items: CorrectionDiffItem[] = []

  if (prev.workDate !== next.workDate) {
    items.push({
      label: 'Work date',
      before: prev.workDate ? formatDateKey(prev.workDate) : '—',
      after: next.workDate ? formatDateKey(next.workDate) : '—',
    })
  }

  if (prev.timeIn !== next.timeIn) {
    items.push({
      label: 'Time In',
      before: prev.timeIn ? formatInstant(prev.timeIn, timeZone, timeFormat) : '—',
      after: next.timeIn ? formatInstant(next.timeIn, timeZone, timeFormat) : '—',
    })
  }

  if ((prev.timeOut ?? '') !== (next.timeOut ?? '')) {
    items.push({
      label: 'Time Out',
      before: prev.timeOut ? formatInstant(prev.timeOut, timeZone, timeFormat) : 'Not recorded (in progress)',
      after: next.timeOut ? formatInstant(next.timeOut, timeZone, timeFormat) : 'Not recorded (in progress)',
    })
  }

  if (prev.status !== next.status) {
    items.push({
      label: 'Status',
      before: prev.status === 'completed' ? 'Completed' : 'In progress',
      after: next.status === 'completed' ? 'Completed' : 'In progress',
    })
  }

  if (
    prev.breakDeductionMode !== next.breakDeductionMode ||
    prev.breakMinutes !== next.breakMinutes ||
    prev.unpaidBreakMilliseconds !== next.unpaidBreakMilliseconds
  ) {
    const formatBreakSummary = (values: AttendanceCorrectionValues) => {
      if (values.unpaidBreakMilliseconds !== undefined) {
        const modeLabel = values.breakDeductionMode === 'configured' ? 'configured' : 'tracked'
        return `${formatDurationHuman(values.unpaidBreakMilliseconds)} (${modeLabel})`
      }
      return `${values.breakMinutes ?? 0}m`
    }
    items.push({
      label: 'Unpaid break',
      before: formatBreakSummary(prev),
      after: formatBreakSummary(next),
    })
  }

  const formatBreakList = (breaks: BreakEventSnapshot[] | undefined) => {
    if (!breaks || breaks.length === 0) return 'None'
    return breaks
      .map((event) => {
        const start = formatInstant(event.startTime, timeZone, timeFormat)
        const end = event.endTime ? formatInstant(event.endTime, timeZone, timeFormat) : 'Open'
        return `${start} – ${end}`
      })
      .join('; ')
  }

  if (
    (prev.breaks || next.breaks) &&
    !areBreakSnapshotsEqual(prev.breaks ?? [], next.breaks ?? [])
  ) {
    items.push({
      label: 'Tracked breaks',
      before: formatBreakList(prev.breaks),
      after: formatBreakList(next.breaks),
    })
  }

  if (prev.creditedMilliseconds !== next.creditedMilliseconds) {
    items.push({
      label: 'Credited time',
      before: prev.creditedMilliseconds !== undefined ? formatDurationHuman(prev.creditedMilliseconds) : '—',
      after: next.creditedMilliseconds !== undefined ? formatDurationHuman(next.creditedMilliseconds) : '—',
    })
  }

  if (items.length === 0 && prev.reviewFlags?.length) {
    items.push({
      label: 'Review flags',
      before: prev.reviewFlags.join(', '),
      after: 'Cleared',
    })
  }

  return items
}
