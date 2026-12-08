import type { ISODate } from '../types/domain'

export const JOURNAL_TITLE_MAX_LENGTH = 120
export const JOURNAL_DESCRIPTION_MAX_LENGTH = 4000
export const JOURNAL_NOTES_MAX_LENGTH = 4000

export interface JournalValidationInput {
  activityDate: ISODate
  title: string
  description: string
  notes: string
}

export interface JournalValidationResult {
  valid: boolean
  errors: {
    activityDate?: string
    title?: string
    description?: string
    notes?: string
  }
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const check = new Date(Date.UTC(year, month - 1, day))
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  )
}

export function validateJournalInput(input: JournalValidationInput): JournalValidationResult {
  const errors: JournalValidationResult['errors'] = {}

  if (!isValidIsoDate(input.activityDate)) {
    errors.activityDate = 'Enter a valid local date (YYYY-MM-DD).'
  }

  if (input.title.trim().length === 0) {
    errors.title = 'Enter an activity title (whitespace-only titles are not allowed).'
  } else if (input.title.length > JOURNAL_TITLE_MAX_LENGTH) {
    errors.title = `Title must be ${JOURNAL_TITLE_MAX_LENGTH} characters or fewer.`
  }

  if (input.description.length > JOURNAL_DESCRIPTION_MAX_LENGTH) {
    errors.description = `Description must be ${JOURNAL_DESCRIPTION_MAX_LENGTH} characters or fewer.`
  }

  if (input.notes.length > JOURNAL_NOTES_MAX_LENGTH) {
    errors.notes = `Notes must be ${JOURNAL_NOTES_MAX_LENGTH} characters or fewer.`
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  }
}

export function buildJournalPreview(description: string, notes: string, maxLength = 140): string {
  const source = description.trim() || notes.trim()
  if (!source) return 'No description added.'
  const singleLine = source.replace(/\s+/g, ' ')
  if (singleLine.length <= maxLength) return singleLine
  return `${singleLine.slice(0, maxLength - 1).trimEnd()}…`
}

export interface JournalDateGroup<T extends { activityDate: ISODate }> {
  date: ISODate
  entries: T[]
}

export function groupJournalEntriesByDate<T extends { activityDate: ISODate }>(
  entries: T[],
): JournalDateGroup<T>[] {
  const map = new Map<ISODate, T[]>()
  for (const entry of entries) {
    const existing = map.get(entry.activityDate)
    if (existing) existing.push(entry)
    else map.set(entry.activityDate, [entry])
  }
  return Array.from(map.entries())
    .sort(([leftDate], [rightDate]) => rightDate.localeCompare(leftDate))
    .map(([date, grouped]) => ({ date, entries: grouped }))
}
