import { useState } from 'react'
import { getProfileInitials, isValidAvatarDataUrl } from '../../utils/profileAvatar'

export type ProfileAvatarSize = 'dashboard' | 'settings' | 'preview'

interface ProfileAvatarProps {
  fullName: string
  avatarDataUrl?: string
  size?: ProfileAvatarSize
  alt?: string
  decorative?: boolean
  className?: string
}

export function ProfileAvatar({
  fullName,
  avatarDataUrl,
  size = 'dashboard',
  alt,
  decorative = false,
  className = '',
}: ProfileAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const canRenderImage = Boolean(
    avatarDataUrl && failedSrc !== avatarDataUrl && isValidAvatarDataUrl(avatarDataUrl),
  )
  const initials = getProfileInitials(fullName)
  const label = alt ?? `${fullName}'s profile picture`

  return (
    <span
      className={`profile-avatar profile-avatar--${size} ${className}`.trim()}
      aria-hidden={decorative ? true : undefined}
      role={decorative || canRenderImage ? undefined : 'img'}
      aria-label={decorative || canRenderImage ? undefined : label}
    >
      {canRenderImage ? (
        <img
          src={avatarDataUrl}
          alt={decorative ? '' : label}
          decoding="async"
          onError={() => setFailedSrc(avatarDataUrl ?? null)}
        />
      ) : (
        <span className="profile-avatar__initials">{initials}</span>
      )}
    </span>
  )
}
