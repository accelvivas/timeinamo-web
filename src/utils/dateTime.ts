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

export function formatInstant(value: string, timeZone: string) {
  const milliseconds = parseInstant(value)
  if (milliseconds === null) return 'Invalid timestamp'
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(milliseconds)
}
