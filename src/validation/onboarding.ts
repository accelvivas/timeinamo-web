import { z } from 'zod'

const localDatePattern = /^\d{4}-\d{2}-\d{2}$/
const localTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/

function isValidLocalDate(value: string) {
  if (!localDatePattern.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format()
    return true
  } catch {
    return false
  }
}

const optionalTrimmedText = (maximum: number) =>
  z.string().trim().max(maximum, `Use ${maximum} characters or fewer.`).transform((value) => value || undefined)

export const onboardingSchema = z.object({
  fullName: z.string().trim().min(1, 'Enter the name you want TimeInamo to display.').max(80, 'Use 80 characters or fewer.'),
  companyName: optionalTrimmedText(100),
  department: optionalTrimmedText(100),
  requiredHours: z.number({ error: 'Enter your required target hours.' }).min(1, 'Target hours must be at least 1.').max(10_000, 'Target hours cannot exceed 10,000.'),
  internshipStartDate: z.string().refine((value) => value === '' || isValidLocalDate(value), 'Enter a valid local date.').transform((value) => value || undefined),
  workingDays: z
    .array(z.enum(['0', '1', '2', '3', '4', '5', '6']))
    .min(1, 'Select at least one normal working day.')
    .transform((days) => days.map(Number)),
  workStart: z.string().regex(localTimePattern, 'Enter a valid start time.'),
  workEnd: z.string().regex(localTimePattern, 'Enter a valid end time.'),
  breakPolicy: z.enum(['none', 'fixed-30', 'fixed-60', 'custom']),
  customBreakMinutes: z.number({ error: 'Enter the usual break length.' }).int('Use whole minutes.').min(0, 'Break length cannot be negative.').max(480, 'Break length cannot exceed 480 minutes.'),
  timezone: z.string().trim().min(1, 'Enter a time zone.').refine(isValidTimeZone, 'Enter a valid IANA time zone, such as Asia/Manila.'),
}).superRefine((values, context) => {
  if (values.workEnd <= values.workStart) {
    context.addIssue({ code: 'custom', path: ['workEnd'], message: 'End time must be later than start time.' })
  }
  if (values.breakPolicy === 'custom' && values.customBreakMinutes < 1) {
    context.addIssue({ code: 'custom', path: ['customBreakMinutes'], message: 'Enter at least 1 minute for a custom break.' })
  }
})

export type OnboardingFormInput = z.input<typeof onboardingSchema>
export type OnboardingValues = z.output<typeof onboardingSchema>

export function getBreakMinutes(values: Pick<OnboardingValues, 'breakPolicy' | 'customBreakMinutes'>) {
  if (values.breakPolicy === 'fixed-30') return 30
  if (values.breakPolicy === 'fixed-60') return 60
  if (values.breakPolicy === 'custom') return values.customBreakMinutes
  return 0
}
