export function toISOString(value: number | Date = Date.now()) {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) throw new RangeError('A valid timestamp is required.')
  return date.toISOString()
}

export function parseInstant(value: string) {
  const milliseconds = Date.parse(value)
  return Number.isFinite(milliseconds) ? milliseconds : null
}

export function getLocalDateKey(instant: number | Date, timeZone: string) {
  const date = instant instanceof Date ? instant : new Date(instant)
  if (!Number.isFinite(date.getTime())) throw new RangeError('A valid timestamp is required.')

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts = formatter.formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  if (!year || !month || !day) throw new RangeError('The local work date could not be determined.')
  return `${year}-${month}-${day}`
}

export function formatInstant(value: string, timeZone: string, timeFormat?: '12-hour' | '24-hour') {
  const milliseconds = parseInstant(value)
  if (milliseconds === null) return 'Invalid timestamp'
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
    ...(timeFormat ? { hour12: timeFormat === '12-hour' } : {}),
  }).format(milliseconds)
}

export function formatTimeInZone(value: string, timeZone: string, timeFormat?: '12-hour' | '24-hour') {
  const milliseconds = parseInstant(value)
  if (milliseconds === null) return 'Invalid timestamp'
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    timeStyle: 'short',
    ...(timeFormat ? { hour12: timeFormat === '12-hour' } : {}),
  }).format(milliseconds)
}

export function formatDateKey(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return dateKey
  const [, year, month, day] = match
  const utcDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12, 0, 0))
  return new Intl.DateTimeFormat(undefined, {
    timeZone: 'UTC',
    dateStyle: 'medium',
  }).format(utcDate)
}

interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

function getZonedDateTimeParts(milliseconds: number, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  const parts = formatter.formatToParts(new Date(milliseconds))
  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const raw = parts.find((part) => part.type === type)?.value
    const value = raw !== undefined ? Number(raw) : Number.NaN
    return value
  }
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') === 24 ? 0 : read('hour'),
    minute: read('minute'),
    second: read('second'),
  }
}

export function formatInstantToLocalInput(value: string, timeZone: string): string {
  const milliseconds = parseInstant(value)
  if (milliseconds === null) return ''
  const parts = getZonedDateTimeParts(milliseconds, timeZone)
  if (Number.isNaN(parts.year)) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export function zonedLocalInputToUtcIso(localInput: string, timeZone: string): string | null {
  const trimmed = localInput.trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] ? Number(match[6]) : 0

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null
  }
  const calendarCheck = new Date(Date.UTC(year, month - 1, day))
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return null
  }

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  let candidate = targetAsUtc

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const observed = getZonedDateTimeParts(candidate, timeZone)
    const observedAsUtc = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
    )
    const delta = targetAsUtc - observedAsUtc
    if (delta === 0) break
    candidate += delta
  }

  // Verify the resolved UTC instant actually formats back to the requested local
  // wall time in `timeZone` (rejects nonexistent DST spring-forward times).
  const verified = getZonedDateTimeParts(candidate, timeZone)
  if (
    verified.year !== year ||
    verified.month !== month ||
    verified.day !== day ||
    verified.hour !== hour ||
    verified.minute !== minute ||
    verified.second !== second
  ) {
    return null
  }

  return new Date(candidate).toISOString()
}

export function spansMultipleLocalDates(timeIn: string, timeOut: string | undefined, timeZone: string): boolean {
  if (!timeOut) return false
  const startMs = parseInstant(timeIn)
  const endMs = parseInstant(timeOut)
  if (startMs === null || endMs === null) return false
  return getLocalDateKey(startMs, timeZone) !== getLocalDateKey(endMs, timeZone)
}
