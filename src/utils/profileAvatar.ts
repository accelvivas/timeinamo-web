export const ACCEPTED_AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const MAX_AVATAR_FILE_BYTES = 5 * 1024 * 1024 // 5 MB raw upload limit
export const MAX_AVATAR_DIMENSION_PX = 256
export const MAX_STORED_DATA_URL_LENGTH = 200_000

const SAFE_IMAGE_DATA_URL_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

export function isValidAvatarDataUrl(value: string | undefined): boolean {
  if (!value) return true
  return value.length <= MAX_STORED_DATA_URL_LENGTH && SAFE_IMAGE_DATA_URL_PATTERN.test(value)
}

export class AvatarValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AvatarValidationError'
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new AvatarValidationError('Could not read the selected image.'))
    }
    reader.onerror = () => reject(new AvatarValidationError('Could not read the selected image.'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new AvatarValidationError('The selected file is not a valid image.'))
    img.src = src
  })
}

/**
 * Validates, resizes, and compresses a local profile picture into a safe
 * data URL stored only in this browser. Never uploads to a remote server.
 */
export async function processProfileAvatarFile(file: File): Promise<string> {
  if (!ACCEPTED_AVATAR_MIME_TYPES.includes(file.type as (typeof ACCEPTED_AVATAR_MIME_TYPES)[number])) {
    throw new AvatarValidationError('Choose a JPG, PNG, or WebP image.')
  }
  if (file.size <= 0) {
    throw new AvatarValidationError('The selected image file is empty.')
  }
  if (file.size > MAX_AVATAR_FILE_BYTES) {
    throw new AvatarValidationError('Choose an image smaller than 5 MB.')
  }

  const rawDataUrl = await readFileAsDataUrl(file)
  const image = await loadImage(rawDataUrl)

  const scale = Math.min(
    1,
    MAX_AVATAR_DIMENSION_PX / Math.max(image.naturalWidth || 1, image.naturalHeight || 1),
  )
  const targetWidth = Math.max(1, Math.round(image.naturalWidth * scale))
  const targetHeight = Math.max(1, Math.round(image.naturalHeight * scale))

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  const context = canvas.getContext('2d')
  if (!context) {
    throw new AvatarValidationError('Your browser could not process this image.')
  }
  context.drawImage(image, 0, 0, targetWidth, targetHeight)

  const compressed = canvas.toDataURL('image/jpeg', 0.85)
  if (!isValidAvatarDataUrl(compressed)) {
    throw new AvatarValidationError('The processed image was too large. Try a smaller photo.')
  }
  return compressed
}
