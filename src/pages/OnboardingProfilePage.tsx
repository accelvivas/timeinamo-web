import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, ArrowLeft, ArrowRight, ImagePlus, ShieldCheck, Trash2, User } from 'lucide-react'
import { useEffect, useState, type ChangeEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { SetupStateScreen } from '../components/SetupStateScreen'
import { Button } from '../components/ui/Button'
import { InputField } from '../components/ui/InputField'
import { useLocalSetupState } from '../hooks/useLocalSetupState'
import { readOnboardingDraft, writeOnboardingDraft } from '../services/onboardingDraftStorage'
import {
  ACCEPTED_AVATAR_MIME_TYPES,
  AvatarValidationError,
  processProfileAvatarFile,
} from '../utils/profileAvatar'
import {
  onboardingProfileSchema,
  type OnboardingFormInput,
  type OnboardingProfileInput,
  type OnboardingProfileValues,
} from '../validation/onboarding'

export function OnboardingProfilePage() {
  const setup = useLocalSetupState()

  if (setup.phase === 'loading') return <SetupStateScreen state="loading" />
  if (setup.phase === 'error') return <SetupStateScreen state="error" />
  if (setup.snapshot.status === 'complete') return <Navigate to="/" replace />

  return (
    <ProfileStepForm
      defaults={setup.snapshot.defaults}
      recovery={setup.snapshot.status === 'malformed'}
    />
  )
}

function ProfileStepForm({
  defaults,
  recovery,
}: {
  defaults: OnboardingFormInput
  recovery: boolean
}) {
  const navigate = useNavigate()
  const draft = readOnboardingDraft()

  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [processingAvatar, setProcessingAvatar] = useState(false)

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm<OnboardingProfileInput, unknown, OnboardingProfileValues>({
    resolver: zodResolver(onboardingProfileSchema),
    defaultValues: {
      fullName: draft?.fullName ?? defaults.fullName,
      companyName: draft?.companyName ?? defaults.companyName,
      department: draft?.department ?? defaults.department,
      avatarDataUrl: draft?.avatarDataUrl ?? defaults.avatarDataUrl,
    },
    mode: 'onBlur',
  })

  const watched = useWatch({ control })

  useEffect(() => {
    writeOnboardingDraft({
      fullName: watched.fullName ?? '',
      companyName: watched.companyName ?? '',
      department: watched.department ?? '',
      avatarDataUrl: watched.avatarDataUrl,
    })
  }, [watched.fullName, watched.companyName, watched.department, watched.avatarDataUrl])

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setAvatarError(null)
    setProcessingAvatar(true)
    try {
      const dataUrl = await processProfileAvatarFile(file)
      setValue('avatarDataUrl', dataUrl, { shouldValidate: true })
    } catch (error) {
      setAvatarError(
        error instanceof AvatarValidationError
          ? error.message
          : 'Could not process the selected image.',
      )
    } finally {
      setProcessingAvatar(false)
    }
  }

  const onContinue = (values: OnboardingProfileValues) => {
    writeOnboardingDraft({
      fullName: values.fullName,
      companyName: values.companyName,
      department: values.department ?? '',
      avatarDataUrl: values.avatarDataUrl,
    })
    navigate('/onboarding/preferences')
  }

  return (
    <main className="onboarding-page">
      <header className="onboarding-header">
        <Brand />
        <ol className="onboarding-steps" aria-label="Setup progress">
          <li className="onboarding-steps__item onboarding-steps__item--active" aria-current="step">
            <span>1</span> Profile
          </li>
          <li className="onboarding-steps__item">
            <span>2</span> Work goals
          </li>
        </ol>
      </header>

      <div className="onboarding-layout">
        <section className="onboarding-intro" aria-labelledby="profile-setup-title">
          <p className="eyebrow">Step 1 of 2 · Local profile</p>
          <h1 id="profile-setup-title">Let&apos;s get to know you.</h1>
          <p>
            Set up your personal workspace to start tracking your work hours and accomplishments.
          </p>

          <aside className="privacy-notice" aria-labelledby="profile-privacy-title">
            <ShieldCheck aria-hidden="true" />
            <div>
              <h2 id="profile-privacy-title">Local profile only</h2>
              <p className="privacy-notice__body">
                Your profile and work records are saved in this browser on this device. Clearing
                browser data may remove them. Your records won&apos;t automatically sync to other
                devices.
              </p>
            </div>
          </aside>

          {recovery && (
            <div className="recovery-notice" role="alert">
              <AlertTriangle aria-hidden="true" />
              <div>
                <strong>Existing local data preserved</strong>
                <p>
                  We found existing records from an earlier session, but your setup details are
                  incomplete. Confirm your profile and work goals to continue without losing past
                  records.
                </p>
              </div>
            </div>
          )}
        </section>

        <form className="onboarding-form" onSubmit={handleSubmit(onContinue)} noValidate>
          <fieldset className="form-section">
            <legend>Personal details</legend>
            <p className="form-section__description">
              No email or password required. These details personalize your dashboard and local
              reports.
            </p>

            <div className="form-grid">
              <InputField
                label="Full Name"
                placeholder="e.g., Gian Accel Hernandez"
                autoComplete="name"
                error={errors.fullName?.message}
                {...register('fullName')}
              />
              <InputField
                label="Organization / Company Name"
                placeholder="e.g., Acme Engineering"
                autoComplete="organization"
                error={errors.companyName?.message}
                {...register('companyName')}
              />
              <InputField
                label="Department (optional)"
                placeholder="e.g., Software Development"
                error={errors.department?.message}
                {...register('department')}
              />
            </div>

            <div className="avatar-upload">
              <span className="field-group__label">Profile Picture (optional)</span>
              <div className="avatar-upload__row">
                <div className="avatar-preview" aria-hidden="true">
                  {watched.avatarDataUrl ? (
                    <img src={watched.avatarDataUrl} alt="" />
                  ) : (
                    <User />
                  )}
                </div>
                <div className="avatar-upload__controls">
                  <div className="avatar-upload__buttons">
                    <label className="button button--secondary avatar-upload__label">
                      <ImagePlus aria-hidden="true" />
                      {processingAvatar
                        ? 'Processing...'
                        : watched.avatarDataUrl
                          ? 'Change photo'
                          : 'Upload photo'}
                      <input
                        type="file"
                        accept={ACCEPTED_AVATAR_MIME_TYPES.join(',')}
                        onChange={handleAvatarChange}
                        disabled={processingAvatar}
                      />
                    </label>
                    {watched.avatarDataUrl && (
                      <Button
                        variant="quiet"
                        onClick={() => {
                          setValue('avatarDataUrl', undefined, { shouldValidate: true })
                          setAvatarError(null)
                        }}
                      >
                        <Trash2 aria-hidden="true" /> Remove
                      </Button>
                    )}
                  </div>
                  <p className="field__support">
                    JPG, PNG, or WebP up to 5 MB. Resized and kept locally in this browser—never
                    uploaded.
                  </p>
                  {(avatarError || errors.avatarDataUrl?.message) && (
                    <p className="field__support field__support--error" role="alert">
                      {avatarError ?? errors.avatarDataUrl?.message}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </fieldset>

          <div className="onboarding-form__footer">
            <Button variant="secondary" onClick={() => navigate('/welcome')}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
            <Button type="submit" disabled={processingAvatar}>
              Continue <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </form>
      </div>
    </main>
  )
}
