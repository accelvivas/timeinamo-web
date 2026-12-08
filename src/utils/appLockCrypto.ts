const PBKDF2_ITERATIONS = 100_000
const SALT_BYTES = 16
const HASH_BITS = 256

export function isWebCryptoAvailable(): boolean {
  return (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.subtle !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  )
}

export function validatePinFormat(pin: string): { valid: boolean; error?: string } {
  if (!/^\d{4,8}$/.test(pin)) {
    return {
      valid: false,
      error: 'PIN must be 4 to 8 digits (numbers 0–9 only).',
    }
  }
  return { valid: true }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}

async function derivePinBits(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  if (!isWebCryptoAvailable()) {
    throw new Error('Web Crypto API is unavailable in this browser context.')
  }
  const encoder = new TextEncoder()
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS,
  )
  return new Uint8Array(derived)
}

export async function hashPin(pin: string): Promise<{
  hashBase64: string
  saltBase64: string
}> {
  const validation = validatePinFormat(pin)
  if (!validation.valid) {
    throw new Error(validation.error)
  }
  const salt = new Uint8Array(SALT_BYTES)
  globalThis.crypto.getRandomValues(salt)
  const derived = await derivePinBits(pin, salt)
  return {
    hashBase64: bytesToBase64(derived),
    saltBase64: bytesToBase64(salt),
  }
}

export async function verifyPin(
  pin: string,
  expectedHashBase64: string,
  saltBase64: string,
): Promise<boolean> {
  if (!pin || !expectedHashBase64 || !saltBase64) return false
  try {
    const salt = base64ToBytes(saltBase64)
    const expected = base64ToBytes(expectedHashBase64)
    const actual = await derivePinBits(pin, salt)
    return constantTimeEqual(actual, expected)
  } catch {
    return false
  }
}
