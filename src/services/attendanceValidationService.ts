import { database } from '../database/database'
import type { AttendanceSession, EntityId, ISODate } from '../types/domain'
import { shiftDateKeyDays } from '../utils/attendanceCalendar'
import { formatInstant, getLocalDateKey } from '../utils/dateTime'
import { findOverlappingAttendanceSession } from '../utils/manualAttendance'

export interface IntervalConflictCheckInput {
  profileId: EntityId
  startMs: number
  endMs: number
  timezone: string
  excludeSessionId?: EntityId
  now?: number
  timeFormat?: '12-hour' | '24-hour'
}

export interface IntervalConflictResult {
  hasConflict: boolean
  conflictingSession?: AttendanceSession
  message?: string
}

/**
 * Centralized attendance overlap validator used across manual entries,
 * session corrections, and unfinished session recovery.
 */
export async function checkAttendanceIntervalConflict({
  profileId,
  startMs,
  endMs,
  timezone,
  excludeSessionId,
  now = Date.now(),
  timeFormat,
}: IntervalConflictCheckInput): Promise<IntervalConflictResult> {
  const startDateKey: ISODate = getLocalDateKey(startMs, timezone)
  const endDateKey: ISODate = getLocalDateKey(endMs, timezone)
  const queryStart = shiftDateKeyDays(startDateKey, -1)
  const queryEnd = shiftDateKeyDays(endDateKey, 1)

  const nearbySessions = await database.attendanceSessions
    .where('[profileId+workDate]')
    .between([profileId, queryStart], [profileId, queryEnd], true, true)
    .toArray()

  const activeSessions = await database.attendanceSessions
    .where('profileId')
    .equals(profileId)
    .filter((session) => session.status === 'in-progress')
    .toArray()

  const candidateMap = new Map<EntityId, AttendanceSession>()
  for (const session of nearbySessions) candidateMap.set(session.id, session)
  for (const session of activeSessions) candidateMap.set(session.id, session)

  const conflict = findOverlappingAttendanceSession(
    startMs,
    endMs,
    Array.from(candidateMap.values()),
    { excludeSessionId, now },
  )

  if (!conflict) {
    return { hasConflict: false }
  }

  const conflictStart = formatInstant(conflict.timeIn, timezone, timeFormat)
  const conflictEnd = conflict.timeOut
    ? formatInstant(conflict.timeOut, timezone, timeFormat)
    : 'In progress'

  return {
    hasConflict: true,
    conflictingSession: conflict,
    message: `This time range overlaps an existing attendance session (${conflictStart} – ${conflictEnd}).`,
  }
}
