import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Globe,
  HardDrive,
  Info,
  RotateCcw,
  Save,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useLocation } from 'react-router-dom'
import { AppearanceSection } from '../components/settings/AppearanceSection'
import { DataBackupSection } from '../components/settings/DataBackupSection'
import { PrivacyLockSection } from '../components/settings/PrivacyLockSection'
import { ProfilePhotoManager } from '../components/settings/ProfilePhotoManager'
import { Button } from '../components/ui/Button'
import { InputField } from '../components/ui/InputField'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import {
  getSettingsSnapshot,
  saveSettings,
  SettingsSaveError,
  type SettingsSnapshot,
} from '../services/settingsService'
import type { BreakPolicy } from '../types/domain'
import {
  settingsSchema,
  SUPPORTED_DATE_FORMATS,
  type SettingsFormInput,
  type SettingsValues,
  type SupportedDateFormat,
} from '../validation/settings'

const DAY_OPTIONS = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '0', label: 'Sun' },
] as const

const BREAK_POLICY_OPTIONS: Array<{ value: BreakPolicy; title: string; detail: string }> = [
  { value: 'none', title: 'No default deduction', detail: '0 minutes deducted unless tracked.' },
  { value: 'fixed-30', title: '30-minute default', detail: '30 unpaid minutes for new configured sessions.' },
  { value: 'fixed-60', title: '60-minute default', detail: '60 unpaid minutes for new configured sessions.' },
  { value: 'custom', title: 'Custom minutes', detail: 'Choose a custom whole-minute deduction.' },
]

const DATE_FORMAT_LABELS: Record<SupportedDateFormat, string> = {
  'MMM d, yyyy': 'Dec 8, 2026 (MMM d, yyyy)',
  'yyyy-MM-dd': '2026-12-08 (YYYY-MM-DD)',
  'MM/dd/yyyy': '12/08/2026 (MM/DD/YYYY)',
  'dd/MM/yyyy': '08/12/2026 (DD/MM/YYYY)',
}

const COMMON_TIMEZONES = [
  'Asia/Manila',
  'Asia/Singapore',
  'Asia/Tokyo',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Australia/Sydney',
]

function inferBreakPolicy(workSettings: SettingsSnapshot['workSettings']): BreakPolicy {
  if (workSettings.breakPolicy) return workSettings.breakPolicy
  if (workSettings.defaultBreakMinutes === 0) return 'none'
  if (workSettings.defaultBreakMinutes === 30) return 'fixed-30'
  if (workSettings.defaultBreakMinutes === 60) return 'fixed-60'
  return 'custom'
}

function toFormValues(snapshot: SettingsSnapshot): SettingsFormInput {
  const breakPolicy = inferBreakPolicy(snapshot.workSettings)
  const dateFormat = SUPPORTED_DATE_FORMATS.includes(
    snapshot.appSettings.preferredDateFormat as SupportedDateFormat,
  )
    ? (snapshot.appSettings.preferredDateFormat as SupportedDateFormat)
    : 'MMM d, yyyy'

  return {
    fullName: snapshot.profile.fullName,
    companyName: snapshot.profile.companyName ?? '',
    department: snapshot.profile.department ?? '',
    avatarDataUrl: snapshot.profile.avatarDataUrl,
    requiredHours: snapshot.workSettings.requiredHours,
    internshipStartDate: snapshot.workSettings.internshipStartDate ?? '',
    workingDays: snapshot.workSettings.workingDays.map(String) as SettingsFormInput['workingDays'],
    workStart: snapshot.workSettings.workStart,
    workEnd: snapshot.workSettings.workEnd,
    breakPolicy,
    customBreakMinutes: snapshot.workSettings.defaultBreakMinutes,
    timezone: snapshot.workSettings.timezone,
    preferredDateFormat: dateFormat,
    preferredTimeFormat: snapshot.appSettings.preferredTimeFormat,
    weeklyGoalEnabled: Boolean(snapshot.workSettings.weeklyGoalEnabled),
    weeklyGoalHours: snapshot.workSettings.weeklyGoalHours ?? 30,
  }
}

export function SettingsPage() {
  const snapshotQuery = useDexieLiveQuery(getSettingsSnapshot, [])
  const location = useLocation()
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [hydratedVersion, setHydratedVersion] = useState<string | null>(null)
  const saveLockRef = useRef(false)

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SettingsFormInput, unknown, SettingsValues>({
    resolver: zodResolver(settingsSchema),
    mode: 'onBlur',
  })

  const selectedBreakPolicy = useWatch({ control, name: 'breakPolicy' })
  const weeklyGoalEnabled = useWatch({ control, name: 'weeklyGoalEnabled' })

  const snapshot = snapshotQuery.status === 'ready' ? snapshotQuery.value : undefined

  useEffect(() => {
    if (!snapshot) return
    const versionKey = `${snapshot.profile.updatedAt}:${snapshot.workSettings.timezone}:${snapshot.workSettings.requiredHours}:${snapshot.workSettings.defaultBreakMinutes}:${snapshot.appSettings.preferredDateFormat}:${snapshot.appSettings.preferredTimeFormat}`
    if (hydratedVersion === null || (!isDirty && hydratedVersion !== versionKey)) {
      reset(toFormValues(snapshot))
      setHydratedVersion(versionKey)
    }
  }, [snapshot, hydratedVersion, isDirty, reset])

  useEffect(() => {
    if (location.hash === '#profile-section' && snapshot) {
      const target = document.getElementById('profile-section')
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [location.hash, snapshot])

  if (snapshotQuery.status === 'loading') {
    return (
      <section className="loading-state" role="status">
        <span className="loading-state__bar" aria-hidden="true" />
        <span>Loading settings...</span>
      </section>
    )
  }

  if (snapshotQuery.status === 'error' || !snapshot) {
    return (
      <section className="boundary-state" role="alert">
        <AlertTriangle aria-hidden="true" />
        <h1>Settings are unavailable</h1>
        <p>Your local profile or preferences could not be read. No attendance data was changed.</p>
      </section>
    )
  }

  const onSubmit = async (validated: SettingsValues) => {
    if (saveLockRef.current) return
    saveLockRef.current = true
    setSaveMessage(null)
    setSaveError(null)
    try {
      const formPayload: SettingsFormInput = {
        ...validated,
        avatarDataUrl: snapshot.profile.avatarDataUrl,
        companyName: validated.companyName ?? '',
        department: validated.department ?? '',
        internshipStartDate: validated.internshipStartDate ?? '',
        workingDays: validated.workingDays.map(String) as SettingsFormInput['workingDays'],
      }
      const saved = await saveSettings(formPayload, crypto.randomUUID())
      reset(toFormValues(saved))
      setSaveMessage(
        'Settings saved locally in this browser. Historical attendance records were not modified.',
      )
    } catch (error) {
      console.error('Failed to save settings.', error)
      setSaveError(
        error instanceof SettingsSaveError
          ? error.message
          : 'Settings could not be saved. No partial changes were committed.',
      )
    } finally {
      saveLockRef.current = false
    }
  }

  const handleUseBrowserTimezone = () => {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (detected) {
      setValue('timezone', detected, { shouldDirty: true, shouldValidate: true })
    }
  }

  return (
    <div className="page-stack">
      <PageSectionHeader
        eyebrow="Local preferences & policies"
        title="Settings"
        description="Customize your personal profile, OJT target, schedule, default break behavior, and display formats. All preferences are stored locally in this browser."
      />

      {snapshot.hasActiveSession && (
        <div className="progress-provisional-notice" role="status">
          <Clock3 aria-hidden="true" />
          <div>
            <strong>An attendance session is currently active</strong>
            <p>
              You can update your preferences safely while timed in. Saving settings will not pause,
              close, or modify your active timer or past attendance records.
            </p>
          </div>
        </div>
      )}

      {saveMessage && (
        <p className="attendance-success journal-notice" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{saveMessage}</span>
        </p>
      )}

      {saveError && (
        <div className="form-error" role="alert">
          <AlertTriangle aria-hidden="true" />
          <p>{saveError}</p>
        </div>
      )}

      <form className="settings-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <fieldset id="profile-section" className="form-section">
          <legend>Local profile</legend>
          <p className="form-section__description">
            Used only on this device for greetings, local correction labels, and personal summaries.
            Optional fields may be left blank without affecting Time In or Time Out.
          </p>
          <ProfilePhotoManager
            profile={snapshot.profile}
            onAvatarUpdated={(updated) => {
              setValue('avatarDataUrl', updated.avatarDataUrl, { shouldDirty: false })
            }}
          />
          <div className="form-grid">
            <InputField
              label="Display name"
              error={errors.fullName?.message}
              {...register('fullName')}
            />
            <InputField
              label="Company or school (optional)"
              error={errors.companyName?.message}
              {...register('companyName')}
            />
            <InputField
              label="Department or team (optional)"
              error={errors.department?.message}
              {...register('department')}
            />
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>OJT / work target</legend>
          <p className="form-section__description">
            Changing target hours updates how future progress is calculated without modifying any
            historical attendance sessions. Set to 0 if you prefer open-ended tracking.
          </p>
          <div className="form-grid">
            <InputField
              label="Required target hours"
              type="number"
              min={0}
              max={10000}
              step="any"
              hint="Enter 0 to track hours without a fixed target."
              error={errors.requiredHours?.message}
              {...register('requiredHours', { valueAsNumber: true })}
            />
            <InputField
              label="Start date (optional)"
              type="date"
              hint="Reference date for your internship or work term."
              error={errors.internshipStartDate?.message}
              {...register('internshipStartDate')}
            />
          </div>

          <div className="settings-weekly-goal">
            <label className="manual-checkbox">
              <input type="checkbox" {...register('weeklyGoalEnabled')} />
              <span>Enable weekly work goal tracking (Monday – Sunday)</span>
            </label>
            <p className="field__support">
              Tracks credited hours each week against your personal target. Updating this target
              affects weekly comparisons without altering recorded attendance.
            </p>
            {weeklyGoalEnabled && (
              <InputField
                label="Weekly target credited hours"
                type="number"
                min={1}
                max={168}
                step="0.5"
                inputMode="decimal"
                hint="Example: 24, 30, or 40 hours per week."
                error={errors.weeklyGoalHours?.message}
                {...register('weeklyGoalHours', { valueAsNumber: true })}
              />
            )}
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Work schedule</legend>
          <p className="form-section__description">
            Your normal working days and shift hours for reference.
          </p>
          <div className="field-group">
            <span className="field-group__label">Working days</span>
            <div className="day-picker" role="group" aria-label="Normal working days">
              {DAY_OPTIONS.map((day) => (
                <label key={day.value}>
                  <input type="checkbox" value={day.value} {...register('workingDays')} />
                  <span>{day.label}</span>
                </label>
              ))}
            </div>
            {errors.workingDays && (
              <p className="field__support field__support--error">{errors.workingDays.message}</p>
            )}
          </div>
          <div className="form-grid">
            <InputField
              label="Typical start time"
              type="time"
              error={errors.workStart?.message}
              {...register('workStart')}
            />
            <InputField
              label="Typical end time"
              type="time"
              error={errors.workEnd?.message}
              {...register('workEnd')}
            />
          </div>
        </fieldset>

        <fieldset className="form-section">
          <legend>Default break behavior</legend>
          <p className="form-section__description">
            Applies only to new sessions that use configured break deduction. Completed and active
            sessions are never retroactively recalculated when this default changes.
          </p>
          <div className="choice-list" role="radiogroup" aria-label="Default break policy">
            {BREAK_POLICY_OPTIONS.map((option) => (
              <label key={option.value} className="choice-card">
                <input type="radio" value={option.value} {...register('breakPolicy')} />
                <span>
                  <strong>{option.title}</strong>
                  <small>{option.detail}</small>
                </span>
              </label>
            ))}
          </div>
          {selectedBreakPolicy === 'custom' && (
            <InputField
              label="Custom default break minutes"
              type="number"
              min={1}
              max={480}
              step={1}
              hint="Whole minutes between 1 and 480."
              error={errors.customBreakMinutes?.message}
              {...register('customBreakMinutes', { valueAsNumber: true })}
            />
          )}
        </fieldset>

        <fieldset className="form-section">
          <legend>Display formats &amp; time zone</legend>
          <p className="form-section__description">
            Controls how dates and times are formatted across the app. Underlying session timestamps
            remain stored as UTC instants.
          </p>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="settings-date-format">Preferred date format</label>
              <select id="settings-date-format" {...register('preferredDateFormat')}>
                {SUPPORTED_DATE_FORMATS.map((format) => (
                  <option key={format} value={format}>
                    {DATE_FORMAT_LABELS[format]}
                  </option>
                ))}
              </select>
              <p className="field__support">Used for local date labels.</p>
            </div>

            <div className="field">
              <label htmlFor="settings-time-format">Preferred time format</label>
              <select id="settings-time-format" {...register('preferredTimeFormat')}>
                <option value="12-hour">12-hour (e.g., 2:30 PM)</option>
                <option value="24-hour">24-hour (e.g., 14:30)</option>
              </select>
              <p className="field__support">Applies to Attendance, History, and Journal views.</p>
            </div>
          </div>

          <div className="settings-timezone-row">
            <InputField
              label="IANA time zone"
              list="common-iana-timezones"
              hint="Examples: Asia/Manila, America/New_York, UTC."
              error={errors.timezone?.message}
              {...register('timezone')}
            />
            <datalist id="common-iana-timezones">
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz} />
              ))}
            </datalist>
            <Button variant="secondary" onClick={handleUseBrowserTimezone}>
              <Globe aria-hidden="true" /> Use browser time zone
            </Button>
          </div>
        </fieldset>

        <div className="settings-save-bar">
          <p>
            {isDirty
              ? 'You have unsaved preference changes.'
              : 'All preferences match your local browser database.'}
          </p>
          <div className="settings-save-bar__actions">
            {isDirty && (
              <Button
                variant="quiet"
                onClick={() => {
                  reset(toFormValues(snapshot))
                  setSaveError(null)
                  setSaveMessage(null)
                }}
                disabled={isSubmitting}
              >
                <RotateCcw aria-hidden="true" /> Reset changes
              </Button>
            )}
            <Button type="submit" disabled={isSubmitting || !isDirty}>
              <Save aria-hidden="true" />
              {isSubmitting ? 'Saving...' : 'Save settings'}
            </Button>
          </div>
        </div>
      </form>

      <section className="foundation-panel" aria-labelledby="settings-storage-title">
        <div className="foundation-panel__heading">
          <div>
            <h2 id="settings-storage-title">Local storage &amp; privacy</h2>
            <p>
              TimeInamo Web is an offline-first personal tracker with no sign-in or cloud account.
            </p>
          </div>
          <span className="history-badge history-badge--neutral">
            TimeInamo Web v{__APP_VERSION__}
          </span>
        </div>

        <dl className="system-list">
          <div>
            <dt>
              <HardDrive aria-hidden="true" /> Browser-local storage
            </dt>
            <dd>
              Your profile, attendance sessions, corrections, and journal entries live solely in
              this browser&apos;s IndexedDB on this device.
            </dd>
          </div>
          <div>
            <dt>
              <Info aria-hidden="true" /> PWA installation is not cloud sync
            </dt>
            <dd>
              Installing TimeInamo as an app on your desktop or phone improves offline access, but
              it does not create an online account or back up your data to a server.
            </dd>
          </div>
          <div>
            <dt>
              <Globe aria-hidden="true" /> Separate from TimeInamo Android
            </dt>
            <dd>
              Web and Android app records are completely separate local databases unless an explicit
              sync or export/import workflow is added later.
            </dd>
          </div>
        </dl>
      </section>

      <AppearanceSection />

      <PrivacyLockSection appSettings={snapshot.appSettings} />

      <DataBackupSection
        timezone={snapshot.workSettings.timezone}
        timeFormat={snapshot.appSettings.preferredTimeFormat}
      />
    </div>
  )
}
