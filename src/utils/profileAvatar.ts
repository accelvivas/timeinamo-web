export const ACCEPTED_AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024 // 5 MB raw upload limit
export const MAX_AVATAR_DIMENSION_PX = 512
export const MAX_STORED_DATA_URL_LENGTH = 200_000

const SAFE_IMAGE_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

export function isValidAvatarDataUrl(value: string | undefined): boolean {
  if (!value) return true
  return value.length <= MAX_STORED_DATA_URL_LENGTH && SAFE_IMAGE_DATA_URL_PATTERN.test(value)
}

export function getProfileInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'U'
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase()
  const first = parts[0].slice(0, 1)
  const last = parts[parts.length - 1].slice(0, 1)
  return `${first}${last}`.toUpperCase()
}

export class AvatarValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AvatarValidationError'
  }
}

function loadImageFromObjectUrl(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new AvatarValidationError('The selected file is not a valid image.'))
    img.src = objectUrl
  })
}

async function decodeImageSource(
  file: File,
): Promise<{
  source: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        }
      }
      bitmap.close()
    } catch {
      // Fall back to HTMLImageElement via Object URL below.
    }
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await loadImageFromObjectUrl(objectUrl)
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (!width || !height) {
      throw new AvatarValidationError('The selected image has invalid dimensions.')
    }
    return {
      source: image,
      width,
      height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    }
  } catch (error) {
    URL.revokeObjectURL(objectUrl)
    throw error
  }
}

/**
 * Validates, center-crops to a square, resizes (max 512x512 without upscaling),
 * and re-encodes a local profile picture into a safe raster data URL stored
 * only in this browser. Strips metadata via canvas re-encoding and never uploads.
 */
export async function processProfileAvatarFile(file: File): Promise<string> {
  if (
    !ACCEPTED_AVATAR_MIME_TYPES.includes(
      file.type as (typeof ACCEPTED_AVATAR_MIME_TYPES)[number],
    )
  ) {
    throw new AvatarValidationError('Choose a JPG, PNG, or WebP image.')
  }
  if (file.size <= 0) {
    throw new AvatarValidationError('The selected image file is empty.')
  }
  if (file.size > MAX_AVATAR_FILE_BYTES) {
    throw new AvatarValidationError('Choose an image smaller than 5 MB.')
  }

  const decoded = await decodeImageSource(file)
  try {
    const side = Math.min(decoded.width, decoded.height)
    if (side <= 0) {
      throw new AvatarValidationError('The selected image has invalid dimensions.')
    }
    const sx = Math.floor((decoded.width - side) / 2)
    const sy = Math.floor((decoded.height - side) / 2)
    const targetSide = Math.max(1, Math.min(MAX_AVATAR_DIMENSION_PX, side))

    const canvas = document.createElement('canvas')
    canvas.width = targetSide
    canvas.height = targetSide
    const context = canvas.getContext('2d')
    if (!context) {
      throw new AvatarValidationError('Your browser could not process this image.')
    }

    context.drawImage(decoded.source, sx, sy, side, side, 0, 0, targetSide, targetSide)

    const qualities = [0.86, 0.75, 0.62]
    for (const quality of qualities) {
      const compressed = canvas.toDataURL('image/jpeg', quality)
      if (isValidAvatarDataUrl(compressed)) {
        return compressed
      }
    }

    throw new AvatarValidationError('The processed image was too large. Try a smaller photo.')
  } finally {
    decoded.cleanup()
  }
}
