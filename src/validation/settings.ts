import { z } from 'zod'
import { isValidAvatarDataUrl } from '../utils/profileAvatar'

const localDatePattern = /^\d{4}-\d{2}-\d{2}$/
const localTimePattern = /^([01]\d|2[0-3]):[0-5]\d$/

export const SUPPORTED_DATE_FORMATS = [
  'MMM d, yyyy',
  'yyyy-MM-dd',
  'MM/dd/yyyy',
  'dd/MM/yyyy',
] as const

export type SupportedDateFormat = (typeof SUPPORTED_DATE_FORMATS)[number]

export function isValidLocalDate(value: string): boolean {
  if (!localDatePattern.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format()
    return true
  } catch {
    return false
  }
}

const optionalTrimmedText = (maximum: number) =>
  z
    .string()
    .trim()
    .max(maximum, `Use ${maximum} characters or fewer.`)
    .transform((value) => value || undefined)

export const settingsSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Enter the display name for your local profile.')
      .max(80, 'Use 80 characters or fewer.'),
    companyName: optionalTrimmedText(100),
    department: optionalTrimmedText(100),
    avatarDataUrl: z
      .string()
      .optional()
      .refine(isValidAvatarDataUrl, 'Choose a valid JPG, PNG, or WebP profile picture.')
      .transform((value) => value || undefined),
    requiredHours: z
      .number({ error: 'Enter a valid number of target hours (0 or more).' })
      .min(0, 'Target hours cannot be negative.')
      .max(10_000, 'Target hours cannot exceed 10,000.'),
    internshipStartDate: z
      .string()
      .refine((value) => value === '' || isValidLocalDate(value), 'Enter a valid local date.')
      .transform((value) => value || undefined),
    workingDays: z
      .array(z.enum(['0', '1', '2', '3', '4', '5', '6']))
      .min(1, 'Select at least one normal working day.')
      .transform((days) => Array.from(new Set(days.map(Number))).sort((a, b) => a - b)),
    workStart: z.string().regex(localTimePattern, 'Enter a valid start time (HH:MM).'),
    workEnd: z.string().regex(localTimePattern, 'Enter a valid end time (HH:MM).'),
    breakPolicy: z.enum(['none', 'fixed-30', 'fixed-60', 'custom']),
    customBreakMinutes: z
      .number({ error: 'Enter whole minutes for your default break.' })
      .int('Use whole minutes.')
      .min(0, 'Break length cannot be negative.')
      .max(480, 'Break length cannot exceed 480 minutes.'),
    timezone: z
      .string()
      .trim()
      .min(1, 'Enter a time zone.')
      .refine(isValidTimeZone, 'Enter a valid IANA time zone, such as Asia/Manila.'),
    preferredDateFormat: z.enum(SUPPORTED_DATE_FORMATS),
    preferredTimeFormat: z.enum(['12-hour', '24-hour']),
    weeklyGoalEnabled: z.boolean().default(false),
    weeklyGoalHours: z
      .number({ error: 'Enter a valid weekly goal in hours.' })
      .min(0, 'Weekly goal cannot be negative.')
      .max(168, 'Weekly goal cannot exceed 168 hours.'),
  })
  .superRefine((values, context) => {
    if (values.workEnd <= values.workStart) {
      context.addIssue({
        code: 'custom',
        path: ['workEnd'],
        message: 'End time must be later than start time.',
      })
    }
    if (values.breakPolicy === 'custom' && values.customBreakMinutes < 1) {
      context.addIssue({
        code: 'custom',
        path: ['customBreakMinutes'],
        message: 'Enter at least 1 minute for a custom default break.',
      })
    }
    if (values.weeklyGoalEnabled && values.weeklyGoalHours < 1) {
      context.addIssue({
        code: 'custom',
        path: ['weeklyGoalHours'],
        message: 'Enter at least 1 hour when weekly goal tracking is enabled.',
      })
    }
  })

export type SettingsFormInput = z.input<typeof settingsSchema>
export type SettingsValues = z.output<typeof settingsSchema>

export function resolveDefaultBreakMinutes(
  values: Pick<SettingsValues, 'breakPolicy' | 'customBreakMinutes'>,
): number {
  if (values.breakPolicy === 'fixed-30') return 30
  if (values.breakPolicy === 'fixed-60') return 60
  if (values.breakPolicy === 'custom') return values.customBreakMinutes
  return 0
}
