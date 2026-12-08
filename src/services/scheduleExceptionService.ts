import { database } from '../database/database'
import type { EntityId, ISODate, LocalTime, ScheduleException, ScheduleExceptionType } from '../types/domain'
import { isValidIsoDate } from '../utils/journalValidation'
import { parseLocalTimeToMinutes } from '../utils/progressIntelligence'

export const SCHEDULE_EXCEPTION_LABELS: Record<ScheduleExceptionType, string> = {
  'nonworking-day': 'Nonworking Day',
  holiday: 'Holiday',
  'planned-leave': 'Planned Leave (user-recorded)',
  'custom-workday': 'Custom Workday',
  'adjusted-schedule': 'Adjusted Schedule',
}

export class ScheduleExceptionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScheduleExceptionError'
  }
}

export interface SaveScheduleExceptionInput {
  profileId: EntityId
  exceptionDate: ISODate
  exceptionType: ScheduleExceptionType
  expectedWorkMinutes?: number
  customWorkStart?: LocalTime
  customWorkEnd?: LocalTime
  notes?: string
}

export async function listScheduleExceptions(profileId: EntityId): Promise<ScheduleException[]> {
  return database.scheduleExceptions
    .where('profileId')
    .equals(profileId)
    .sortBy('exceptionDate')
}

export async function listScheduleExceptionsInRange(
  profileId: EntityId,
  startDate: ISODate,
  endDate: ISODate,
): Promise<ScheduleException[]> {
  return database.scheduleExceptions
    .where('[profileId+exceptionDate]')
    .between([profileId, startDate], [profileId, endDate], true, true)
    .toArray()
}

export async function saveScheduleException(
  input: SaveScheduleExceptionInput,
): Promise<ScheduleException> {
  if (!isValidIsoDate(input.exceptionDate)) {
    throw new ScheduleExceptionError('Enter a valid calendar date (YYYY-MM-DD).')
  }

  const isWorkingOverride =
    input.exceptionType === 'custom-workday' || input.exceptionType === 'adjusted-schedule'

  let expectedWorkMinutes: number | undefined
  if (isWorkingOverride) {
    if (
      input.expectedWorkMinutes === undefined ||
      !Number.isInteger(input.expectedWorkMinutes) ||
      input.expectedWorkMinutes < 1 ||
      input.expectedWorkMinutes > 1440
    ) {
      throw new ScheduleExceptionError(
        'Enter expected credited minutes between 1 and 1440 for a custom or adjusted workday.',
      )
    }
    expectedWorkMinutes = input.expectedWorkMinutes
  }

  if (input.customWorkStart && parseLocalTimeToMinutes(input.customWorkStart) === null) {
    throw new ScheduleExceptionError('Enter a valid custom start time (HH:MM).')
  }
  if (input.customWorkEnd && parseLocalTimeToMinutes(input.customWorkEnd) === null) {
    throw new ScheduleExceptionError('Enter a valid custom end time (HH:MM).')
  }

  const trimmedNotes = input.notes?.trim()
  if (trimmedNotes && trimmedNotes.length > 500) {
    throw new ScheduleExceptionError('Notes must be 500 characters or fewer.')
  }

  const nowIso = new Date().toISOString()

  // Never touches attendanceSessions — schedule exceptions are planning-only.
  return database.transaction('rw', database.scheduleExceptions, async () => {
    const existing = await database.scheduleExceptions
      .where('[profileId+exceptionDate]')
      .equals([input.profileId, input.exceptionDate])
      .first()

    const record: ScheduleException = {
      id: existing?.id ?? crypto.randomUUID(),
      profileId: input.profileId,
      exceptionDate: input.exceptionDate,
      exceptionType: input.exceptionType,
      ...(isWorkingOverride && expectedWorkMinutes !== undefined ? { expectedWorkMinutes } : {}),
      ...(isWorkingOverride && input.customWorkStart ? { customWorkStart: input.customWorkStart } : {}),
      ...(isWorkingOverride && input.customWorkEnd ? { customWorkEnd: input.customWorkEnd } : {}),
      ...(trimmedNotes ? { notes: trimmedNotes } : {}),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    }

    await database.scheduleExceptions.put(record)
    return record
  })
}

export async function deleteScheduleException(
  exceptionId: EntityId,
  profileId: EntityId,
): Promise<boolean> {
  return database.transaction('rw', database.scheduleExceptions, async () => {
    const existing = await database.scheduleExceptions.get(exceptionId)
    if (!existing || existing.profileId !== profileId) return false
    await database.scheduleExceptions.delete(exceptionId)
    return true
  })
}
