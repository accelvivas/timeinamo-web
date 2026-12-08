import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, CheckCircle2, HardDrive, ShieldCheck } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { SetupStateScreen } from '../components/SetupStateScreen'
import { Button } from '../components/ui/Button'
import { InputField } from '../components/ui/InputField'
import { useLocalSetupState } from '../hooks/useLocalSetupState'
import { readOnboardingDraft, writeOnboardingDraft } from '../services/onboardingDraftStorage'
import { saveOnboarding, SetupSaveError } from '../services/onboardingService'
import {
  onboardingPreferencesSchema,
  onboardingProfileSchema,
  type OnboardingFormInput,
  type OnboardingPreferencesInput,
  type OnboardingPreferencesValues,
  type OnboardingProfileValues,
} from '../validation/onboarding'

const WORKING_DAYS = [
  { value: '1', label: 'Mon' },
  { value: '2', label: 'Tue' },
  { value: '3', label: 'Wed' },
  { value: '4', label: 'Thu' },
  { value: '5', label: 'Fri' },
  { value: '6', label: 'Sat' },
  { value: '0', label: 'Sun' },
] as const

const BREAK_OPTIONS = [
  {
    value: 'none',
    label: 'No automatic break deduction',
    detail: 'Do not deduct an unpaid break automatically.',
  },
  {
    value: 'fixed-30',
    label: '30-minute unpaid break',
    detail: 'Deduct 30 unpaid minutes from credited working hours.',
  },
  {
    value: 'fixed-60',
    label: '60-minute unpaid break',
    detail: 'Deduct 60 unpaid minutes from credited working hours.',
  },
  {
    value: 'custom',
    label: 'Custom duration',
    detail: 'Choose another usual unpaid break length.',
  },
] as const

export function OnboardingPreferencesPage() {
  const setup = useLocalSetupState()

  if (setup.phase === 'loading') return <SetupStateScreen state="loading" />
  if (setup.phase === 'error') return <SetupStateScreen state="error" />
  if (setup.snapshot.status === 'complete') return <Navigate to="/" replace />

  const draft = readOnboardingDraft()
  const profileCandidate = {
    fullName: draft?.fullName ?? setup.snapshot.defaults.fullName,
    companyName: draft?.companyName ?? setup.snapshot.defaults.companyName,
    department: draft?.department ?? setup.snapshot.defaults.department,
    avatarDataUrl: draft?.avatarDataUrl ?? setup.snapshot.defaults.avatarDataUrl,
  }
  const parsedProfile = onboardingProfileSchema.safeParse(profileCandidate)
  if (!parsedProfile.success) {
    return <Navigate to="/onboarding/profile" replace />
  }

  return (
    <PreferencesStepForm
      defaults={setup.snapshot.defaults}
      profileValues={parsedProfile.data}
      recovery={setup.snapshot.status === 'malformed'}
    />
  )
}

function PreferencesStepForm({
  defaults,
  profileValues,
  recovery,
}: {
  defaults: OnboardingFormInput
  profileValues: OnboardingProfileValues
  recovery: boolean
}) {
  const navigate = useNavigate()
  const draft = readOnboardingDraft()
  const submitLockRef = useRef(false)

  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingPreferencesInput, unknown, OnboardingPreferencesValues>({
    resolver: zodResolver(onboardingPreferencesSchema),
    defaultValues: {
      requiredHours: draft?.requiredHours ?? defaults.requiredHours,
      internshipStartDate: draft?.internshipStartDate ?? defaults.internshipStartDate,
      workingDays: draft?.workingDays ?? defaults.workingDays,
      workStart: draft?.workStart ?? defaults.workStart,
      workEnd: draft?.workEnd ?? defaults.workEnd,
      breakPolicy: draft?.breakPolicy ?? defaults.breakPolicy,
      customBreakMinutes: draft?.customBreakMinutes ?? defaults.customBreakMinutes,
      timezone: draft?.timezone ?? defaults.timezone,
    },
    mode: 'onBlur',
  })

  const watched = useWatch({ control })
  const breakPolicy = watched.breakPolicy

  useEffect(() => {
    writeOnboardingDraft({
      requiredHours:
        typeof watched.requiredHours === 'number' && Number.isFinite(watched.requiredHours)
          ? watched.requiredHours
          : defaults.requiredHours,
      internshipStartDate: watched.internshipStartDate ?? '',
      workingDays: (watched.workingDays as OnboardingFormInput['workingDays']) ?? defaults.workingDays,
      workStart: watched.workStart ?? defaults.workStart,
      workEnd: watched.workEnd ?? defaults.workEnd,
      breakPolicy: watched.breakPolicy ?? defaults.breakPolicy,
      customBreakMinutes:
        typeof watched.customBreakMinutes === 'number' && Number.isFinite(watched.customBreakMinutes)
          ? watched.customBreakMinutes
          : defaults.customBreakMinutes,
      timezone: watched.timezone ?? defaults.timezone,
    })
  }, [
    watched.requiredHours,
    watched.internshipStartDate,
    watched.workingDays,
    watched.workStart,
    watched.workEnd,
    watched.breakPolicy,
    watched.customBreakMinutes,
    watched.timezone,
    defaults,
  ])

  const onCompleteSetup = async (preferences: OnboardingPreferencesValues) => {
    if (submitLockRef.current) return
    submitLockRef.current = true
    try {
      const { profile } = await saveOnboarding(
        {
          ...profileValues,
          ...preferences,
        },
        { repair: recovery },
      )
      const firstName = profile.fullName.trim().split(/\s+/)[0] || 'there'
      navigate('/onboarding/complete', {
        replace: true,
        state: { justCompleted: true, firstName },
      })
    } catch (error) {
      const message =
        error instanceof SetupSaveError
          ? error.message
          : 'Setup could not be saved. No partial profile was committed.'
      setError('root.storage', { type: 'server', message })
    } finally {
      submitLockRef.current = false
    }
  }

  return (
    <main className="onboarding-page">
      <header className="onboarding-header">
        <Brand />
        <ol className="onboarding-steps" aria-label="Setup progress">
          <li className="onboarding-steps__item onboarding-steps__item--done">
            <span>1</span> Profile
          </li>
          <li className="onboarding-steps__item onboarding-steps__item--active" aria-current="step">
            <span>2</span> Work goals
          </li>
        </ol>
      </header>

      <div className="onboarding-layout">
        <section className="onboarding-intro" aria-labelledby="preferences-setup-title">
          <p className="eyebrow">Step 2 of 2 · Work &amp; OJT goals</p>
          <h1 id="preferences-setup-title">Set your work goals.</h1>
          <p>Personalize your attendance tracking and progress calculations.</p>

          <aside className="privacy-notice" aria-labelledby="prefs-privacy-title">
            <ShieldCheck aria-hidden="true" />
            <div>
              <h2 id="prefs-privacy-title">Stored locally in this browser</h2>
              <p className="privacy-notice__body">
                Your profile and work records are saved in this browser on this device. Clearing
                browser data may remove them. Your records won&apos;t automatically sync to other
                devices.
              </p>
            </div>
          </aside>
        </section>

        <form className="onboarding-form" onSubmit={handleSubmit(onCompleteSetup)} noValidate>
          <fieldset className="form-section">
            <legend>OJT &amp; work requirement</legend>
            <p className="form-section__description">
              Defaults to 400 hours for a new OJT profile. Adjust this to match your actual
              requirement—you can change it later in Settings without altering past records.
            </p>
            <div className="form-grid">
              <InputField
                label="Required Hours"
                type="number"
                min="1"
                max="10000"
                step="0.5"
                inputMode="decimal"
                error={errors.requiredHours?.message}
                {...register('requiredHours', { valueAsNumber: true })}
              />
              <InputField
                label="Internship / Work Start Date (optional)"
                type="date"
                hint="User-selectable local calendar date."
                error={errors.internshipStartDate?.message}
                {...register('internshipStartDate')}
              />
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend>Work schedule &amp; time zone</legend>
            <p className="form-section__description">
              Defaults to 8:00 AM – 4:00 PM in Asia/Manila. Setting your schedule does not create
              attendance records.
            </p>
            <div className="field-group">
              <span className="field-group__label">Working Days</span>
              <div className="day-picker" role="group" aria-label="Working days">
                {WORKING_DAYS.map((day) => (
                  <label key={day.value}>
                    <input type="checkbox" value={day.value} {...register('workingDays')} />
                    <span>{day.label}</span>
                  </label>
                ))}
              </div>
              {errors.workingDays?.message && (
                <p className="field__support field__support--error">{errors.workingDays.message}</p>
              )}
            </div>

            <div className="form-grid form-grid--times">
              <InputField
                label="Start Time"
                type="time"
                error={errors.workStart?.message}
                {...register('workStart')}
              />
              <InputField
                label="End Time"
                type="time"
                error={errors.workEnd?.message}
                {...register('workEnd')}
              />
              <InputField
                label="Timezone"
                list="onboarding-timezone-suggestions"
                hint="Default: Asia/Manila. Timestamps are stored in UTC for accurate calculations."
                error={errors.timezone?.message}
                {...register('timezone')}
              />
              <datalist id="onboarding-timezone-suggestions">
                <option value="Asia/Manila" />
                <option value="Asia/Singapore" />
                <option value="Asia/Tokyo" />
                <option value="UTC" />
                <option value="America/New_York" />
                <option value="America/Los_Angeles" />
                <option value="Europe/London" />
              </datalist>
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend>Break preferences</legend>
            <p className="form-section__description">
              An unpaid break is excluded from credited working hours. Choose the default that fits
              your routine.
            </p>
            <div className="choice-list" role="radiogroup" aria-label="Break preferences">
              {BREAK_OPTIONS.map((option) => (
                <label key={option.value} className="choice-card">
                  <input type="radio" value={option.value} {...register('breakPolicy')} />
                  <span>
                    <strong>{option.label}</strong>
                    <small>{option.detail}</small>
                  </span>
                </label>
              ))}
            </div>
            {breakPolicy === 'custom' && (
              <InputField
                label="Custom Break Minutes"
                type="number"
                min="1"
                max="480"
                step="1"
                inputMode="numeric"
                hint="Enter whole minutes between 1 and 480."
                error={errors.customBreakMinutes?.message}
                {...register('customBreakMinutes', { valueAsNumber: true })}
              />
            )}
          </fieldset>

          {errors.root?.storage?.message && (
            <div className="form-error" role="alert">
              <HardDrive aria-hidden="true" />
              <p>{errors.root.storage.message}</p>
            </div>
          )}

          <div className="onboarding-form__footer">
            <Button
              variant="secondary"
              onClick={() => navigate('/onboarding/profile')}
              disabled={isSubmitting}
            >
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              <CheckCircle2 aria-hidden="true" />
              {isSubmitting ? 'Saving setup...' : 'Complete Setup'}
            </Button>
          </div>
        </form>
      </div>
    </main>
  )
}
