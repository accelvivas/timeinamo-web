import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, HardDrive, ShieldCheck } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { SetupStateScreen } from '../components/SetupStateScreen'
import { Button } from '../components/ui/Button'
import { InputField } from '../components/ui/InputField'
import { useLocalSetupState } from '../hooks/useLocalSetupState'
import { saveOnboarding, SetupSaveError } from '../services/onboardingService'
import { onboardingSchema, type OnboardingFormInput, type OnboardingValues } from '../validation/onboarding'

const workingDays = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
]

const breakOptions = [
  { value: 'none', label: 'No default break', detail: 'Do not deduct a break automatically.' },
  { value: 'fixed-30', label: '30 minutes', detail: 'Use a 30-minute default break.' },
  { value: 'fixed-60', label: '60 minutes', detail: 'Use a 60-minute default break.' },
  { value: 'custom', label: 'Custom', detail: 'Set another usual break length.' },
] as const

export function OnboardingPage() {
  const setup = useLocalSetupState()

  if (setup.phase === 'loading') return <SetupStateScreen state="loading" />
  if (setup.phase === 'error') return <SetupStateScreen state="error" />
  if (setup.snapshot.status === 'complete') return <Navigate to="/" replace />

  return (
    <OnboardingForm
      defaults={setup.snapshot.defaults}
      recovery={setup.snapshot.status === 'malformed'}
    />
  )
}

function OnboardingForm({ defaults, recovery }: { defaults: OnboardingFormInput; recovery: boolean }) {
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormInput, unknown, OnboardingValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: defaults,
    mode: 'onBlur',
  })

  const breakPolicy = useWatch({ control, name: 'breakPolicy' })

  const submit = async (values: OnboardingValues) => {
    try {
      await saveOnboarding(values, { repair: recovery })
      navigate('/', { replace: true })
    } catch (error) {
      const message = error instanceof SetupSaveError
        ? error.message
        : 'Setup could not be saved. No partial profile was committed.'
      setError('root.storage', { type: 'server', message })
    }
  }

  return (
    <main className="onboarding-page">
      <header className="onboarding-header"><Brand /></header>
      <div className="onboarding-layout">
        <section className="onboarding-intro" aria-labelledby="setup-title">
          <p className="eyebrow">First-time setup</p>
          <h1 id="setup-title">Set up your local workspace</h1>
          <p>Tell TimeInamo how you normally work. You can update these settings later.</p>

          <aside className="privacy-notice" aria-labelledby="privacy-title">
            <ShieldCheck aria-hidden="true" />
            <div>
              <h2 id="privacy-title">Your records stay in this browser</h2>
              <ul>
                <li>There is no account or cloud login.</li>
                <li>Clearing browser data or storage eviction can delete your records.</li>
                <li>TimeInamo Web and mobile records do not automatically sync.</li>
              </ul>
            </div>
          </aside>

          {recovery && (
            <div className="recovery-notice" role="alert">
              <AlertTriangle aria-hidden="true" />
              <div>
                <strong>Setup needs repair</strong>
                <p>Existing setup data is incomplete or malformed. Review the recovered values and save them to continue.</p>
              </div>
            </div>
          )}
        </section>

        <form className="onboarding-form" onSubmit={handleSubmit(submit)} noValidate>
          <fieldset className="form-section">
            <legend>About you</legend>
            <p className="form-section__description">Only a display name is required. Do not enter contact details or passwords.</p>
            <div className="form-grid">
              <InputField
                label="Display name"
                autoComplete="name"
                error={errors.fullName?.message}
                {...register('fullName')}
              />
              <InputField
                label="School or company (optional)"
                autoComplete="organization"
                error={errors.companyName?.message}
                {...register('companyName')}
              />
              <InputField
                label="Department (optional)"
                error={errors.department?.message}
                {...register('department')}
              />
              <InputField
                label="Internship start date (optional)"
                type="date"
                hint="Stored as a local calendar date."
                error={errors.internshipStartDate?.message}
                {...register('internshipStartDate')}
              />
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend>Work requirement</legend>
            <p className="form-section__description">The suggested 400 hours is editable and is not assumed to be your actual requirement.</p>
            <InputField
              label="Required target hours"
              type="number"
              min="1"
              max="10000"
              step="0.5"
              inputMode="decimal"
              error={errors.requiredHours?.message}
              {...register('requiredHours', { valueAsNumber: true })}
            />
          </fieldset>

          <fieldset className="form-section">
            <legend>Normal schedule</legend>
            <p className="form-section__description">Choose your usual schedule. This does not create attendance records.</p>
            <div className="field-group">
              <span className="field-group__label">Working days</span>
              <div className="day-picker">
                {workingDays.map((day) => (
                  <label key={day.value}>
                    <input type="checkbox" value={day.value} {...register('workingDays')} />
                    <span>{day.label}</span>
                  </label>
                ))}
              </div>
              {errors.workingDays?.message && <p className="field__support field__support--error">{errors.workingDays.message}</p>}
            </div>

            <div className="form-grid form-grid--times">
              <InputField label="Default start time" type="time" error={errors.workStart?.message} {...register('workStart')} />
              <InputField label="Default end time" type="time" error={errors.workEnd?.message} {...register('workEnd')} />
              <InputField
                label="Time zone"
                list="timezone-suggestions"
                hint="Uses Asia/Manila by default."
                error={errors.timezone?.message}
                {...register('timezone')}
              />
              <datalist id="timezone-suggestions">
                <option value="Asia/Manila" />
                <option value="Asia/Singapore" />
                <option value="Asia/Tokyo" />
                <option value="UTC" />
              </datalist>
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend>Default break policy</legend>
            <p className="form-section__description">Choose the break normally associated with a full work session.</p>
            <div className="choice-list">
              {breakOptions.map((option) => (
                <label key={option.value} className="choice-card">
                  <input type="radio" value={option.value} {...register('breakPolicy')} />
                  <span><strong>{option.label}</strong><small>{option.detail}</small></span>
                </label>
              ))}
            </div>
            {breakPolicy === 'custom' && (
              <InputField
                label="Custom break minutes"
                type="number"
                min="1"
                max="480"
                step="1"
                inputMode="numeric"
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
            <p>Saving creates only your local profile and settings. No attendance entry is created.</p>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving setup...' : recovery ? 'Repair and continue' : 'Save and continue'}
            </Button>
          </div>
        </form>
      </div>
    </main>
  )
}
