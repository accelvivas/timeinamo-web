import { AlertTriangle, Camera, CheckCircle2, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import { ProfileAvatar } from '../ui/ProfileAvatar'
import { SettingsSaveError, updateProfileAvatar } from '../../services/settingsService'
import type { Profile } from '../../types/domain'
import {
  ACCEPTED_AVATAR_MIME_TYPES,
  AvatarValidationError,
  processProfileAvatarFile,
} from '../../utils/profileAvatar'

interface ProfilePhotoManagerProps {
  profile: Profile
  onAvatarUpdated: (updatedProfile: Profile) => void
}

export function ProfilePhotoManager({ profile, onAvatarUpdated }: ProfilePhotoManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const actionLockRef = useRef(false)

  const [processing, setProcessing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null)
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || processing || saving) return

    setProcessing(true)
    setErrorMessage(null)
    setSuccessMessage(null)
    try {
      const processedDataUrl = await processProfileAvatarFile(file)
      setPendingPreviewUrl(processedDataUrl)
    } catch (error) {
      setErrorMessage(
        error instanceof AvatarValidationError
          ? error.message
          : 'Could not process the selected image. Choose a valid JPG, PNG, or WebP file.',
      )
    } finally {
      setProcessing(false)
    }
  }

  const handleConfirmPhoto = async () => {
    if (!pendingPreviewUrl || actionLockRef.current || saving) return
    actionLockRef.current = true
    setSaving(true)
    setErrorMessage(null)
    setSuccessMessage(null)
    try {
      const updated = await updateProfileAvatar(pendingPreviewUrl)
      onAvatarUpdated(updated)
      setPendingPreviewUrl(null)
      setSuccessMessage('Profile picture updated locally in this browser.')
    } catch (error) {
      setErrorMessage(
        error instanceof SettingsSaveError
          ? error.message
          : 'Could not save the new profile picture. Your previous photo was preserved.',
      )
    } finally {
      actionLockRef.current = false
      setSaving(false)
    }
  }

  const handleConfirmRemove = async () => {
    if (actionLockRef.current || saving) return
    actionLockRef.current = true
    setSaving(true)
    setErrorMessage(null)
    setSuccessMessage(null)
    try {
      const updated = await updateProfileAvatar(undefined)
      onAvatarUpdated(updated)
      setRemoveDialogOpen(false)
      setSuccessMessage('Profile picture removed. Initials fallback is now shown.')
    } catch (error) {
      setErrorMessage(
        error instanceof SettingsSaveError
          ? error.message
          : 'Could not remove the profile picture. Please try again.',
      )
    } finally {
      actionLockRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="settings-profile-card">
      <div className="settings-profile-card__main">
        <ProfileAvatar
          fullName={profile.fullName}
          avatarDataUrl={profile.avatarDataUrl}
          size="settings"
        />
        <div className="settings-profile-card__identity">
          <h3>{profile.fullName}</h3>
          {(profile.companyName || profile.department) && (
            <p className="settings-profile-card__meta">
              {[profile.companyName, profile.department].filter(Boolean).join(' · ')}
            </p>
          )}
          <div className="settings-profile-card__actions">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_AVATAR_MIME_TYPES.join(',')}
              className="sr-only"
              onChange={handleFileChange}
              aria-label="Choose a profile picture (JPG, PNG, or WebP)"
            />
            <Button
              variant="secondary"
              onClick={() => {
                setErrorMessage(null)
                fileInputRef.current?.click()
              }}
              disabled={processing || saving}
            >
              <Camera aria-hidden="true" />
              {processing ? 'Processing...' : profile.avatarDataUrl ? 'Change Photo' : 'Upload Photo'}
            </Button>
            {profile.avatarDataUrl && (
              <Button
                variant="quiet"
                className="button--delete"
                onClick={() => {
                  setErrorMessage(null)
                  setRemoveDialogOpen(true)
                }}
                disabled={processing || saving}
              >
                <Trash2 aria-hidden="true" />
                Remove Photo
              </Button>
            )}
          </div>
          <p className="field__hint">
            JPG, PNG, or WebP up to 5 MB. Cropped to a square and saved locally in this browser.
          </p>
        </div>
      </div>

      {successMessage && (
        <p className="attendance-success settings-profile-feedback" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{successMessage}</span>
        </p>
      )}

      {errorMessage && (
        <p className="attendance-error settings-profile-feedback" role="alert">
          <AlertTriangle aria-hidden="true" />
          <span>{errorMessage}</span>
        </p>
      )}

      <DialogShell
        open={pendingPreviewUrl !== null}
        title="Confirm profile picture"
        description="Review how your cropped circular avatar will appear on your Home Dashboard and Settings."
        disableClose={saving}
        onClose={() => {
          if (!saving) setPendingPreviewUrl(null)
        }}
      >
        <div className="avatar-confirm-dialog">
          <div className="avatar-confirm-dialog__preview">
            {pendingPreviewUrl && (
              <ProfileAvatar
                fullName={profile.fullName}
                avatarDataUrl={pendingPreviewUrl}
                size="preview"
                alt="Preview of your new profile picture"
              />
            )}
          </div>
          <p className="detail-dialog__muted">
            Your previous photo remains untouched until you confirm. Saved locally in this browser
            with no external upload.
          </p>
          <div className="dialog-choice-actions">
            <Button
              variant="quiet"
              onClick={() => setPendingPreviewUrl(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button onClick={() => void handleConfirmPhoto()} disabled={saving}>
              {saving ? 'Saving...' : 'Save Photo'}
            </Button>
          </div>
        </div>
      </DialogShell>

      <DialogShell
        open={removeDialogOpen}
        title="Remove profile picture?"
        description="This removes only your saved profile image from this browser."
        disableClose={saving}
        onClose={() => {
          if (!saving) setRemoveDialogOpen(false)
        }}
      >
        <div className="avatar-confirm-dialog">
          <p className="detail-dialog__muted">
            Your name, organization, department, attendance records, and journal entries will not be
            affected. A clean initials avatar will be displayed instead.
          </p>
          <div className="dialog-choice-actions">
            <Button
              variant="quiet"
              onClick={() => setRemoveDialogOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleConfirmRemove()}
              disabled={saving}
            >
              <Trash2 aria-hidden="true" />
              {saving ? 'Removing...' : 'Remove Photo'}
            </Button>
          </div>
        </div>
      </DialogShell>
    </div>
  )
}
