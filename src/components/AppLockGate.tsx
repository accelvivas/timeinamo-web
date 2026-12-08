import { Delete, Lock, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './ui/Button'
import { database } from '../database/database'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import { verifyAppLockPin } from '../services/privacyService'

interface AppLockGateProps {
  children: ReactNode
}

const MAX_FAILED_ATTEMPTS = 5
const COOLDOWN_SECONDS = 30

export function AppLockGate({ children }: AppLockGateProps) {
  const settingsQuery = useDexieLiveQuery(
    () => database.appSettings.get('app'),
    [],
  )

  const settings = settingsQuery.status === 'ready' ? settingsQuery.value : undefined
  const lockEnabled = Boolean(
    settings?.appLockEnabled && settings.pinHashBase64 && settings.pinSaltBase64,
  )
  const lockMode = settings?.appLockMode ?? 'on-launch'

  const initializedRef = useRef(false)
  const [locked, setLocked] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [failedAttempts, setFailedAttempts] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Lock on initial app launch if App Lock was already enabled in IndexedDB.
  useEffect(() => {
    if (settingsQuery.status !== 'ready') return
    if (!initializedRef.current) {
      initializedRef.current = true
      if (lockEnabled) {
        setLocked(true)
      }
    } else if (!lockEnabled && locked) {
      setLocked(false)
    }
  }, [settingsQuery.status, lockEnabled, locked])

  // Manual lock trigger from Settings.
  useEffect(() => {
    const handleManualLock = () => {
      if (lockEnabled) {
        setPinInput('')
        setErrorMessage(null)
        setLocked(true)
      }
    }
    window.addEventListener('timeinamo:lock-now', handleManualLock)
    return () => window.removeEventListener('timeinamo:lock-now', handleManualLock)
  }, [lockEnabled])

  // Auto-lock on inactivity or when browser tab is backgrounded.
  useEffect(() => {
    if (!lockEnabled || locked) return

    if (lockMode === 'on-background') {
      const handleVisibility = () => {
        if (document.visibilityState === 'hidden') {
          setPinInput('')
          setErrorMessage(null)
          setLocked(true)
        }
      }
      document.addEventListener('visibilitychange', handleVisibility)
      return () => document.removeEventListener('visibilitychange', handleVisibility)
    }

    if (lockMode === 'inactivity-5m' || lockMode === 'inactivity-15m') {
      const timeoutMs = lockMode === 'inactivity-5m' ? 5 * 60_000 : 15 * 60_000
      let timerId = window.setTimeout(() => {
        setPinInput('')
        setErrorMessage(null)
        setLocked(true)
      }, timeoutMs)

      const resetTimer = () => {
        window.clearTimeout(timerId)
        timerId = window.setTimeout(() => {
          setPinInput('')
          setErrorMessage(null)
          setLocked(true)
        }, timeoutMs)
      }

      const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'scroll']
      for (const evt of events) {
        window.addEventListener(evt, resetTimer, { passive: true })
      }
      return () => {
        window.clearTimeout(timerId)
        for (const evt of events) {
          window.removeEventListener(evt, resetTimer)
        }
      }
    }

    return undefined
  }, [lockEnabled, locked, lockMode])

  // Countdown tick while retry throttling is active.
  useEffect(() => {
    if (!cooldownUntil) return
    const interval = window.setInterval(() => {
      const current = Date.now()
      setNowMs(current)
      if (current >= cooldownUntil) {
        setCooldownUntil(null)
        setFailedAttempts(0)
        setErrorMessage(null)
      }
    }, 500)
    return () => window.clearInterval(interval)
  }, [cooldownUntil])

  const remainingCooldownSeconds = cooldownUntil
    ? Math.max(0, Math.ceil((cooldownUntil - nowMs) / 1000))
    : 0
  const isThrottled = remainingCooldownSeconds > 0

  const handleSubmit = async () => {
    if (verifying || isThrottled || !pinInput) return
    setVerifying(true)
    setErrorMessage(null)
    try {
      const ok = await verifyAppLockPin(pinInput)
      if (ok) {
        setPinInput('')
        setFailedAttempts(0)
        setCooldownUntil(null)
        setLocked(false)
      } else {
        const nextAttempts = failedAttempts + 1
        setPinInput('')
        setFailedAttempts(nextAttempts)
        if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
          const until = Date.now() + COOLDOWN_SECONDS * 1000
          setNowMs(Date.now())
          setCooldownUntil(until)
          setErrorMessage(
            `Too many incorrect PIN attempts. Please wait ${COOLDOWN_SECONDS} seconds before trying again. Your local records are safe and unchanged.`,
          )
        } else {
          setErrorMessage(
            `Incorrect PIN (${MAX_FAILED_ATTEMPTS - nextAttempts} attempt${
              MAX_FAILED_ATTEMPTS - nextAttempts === 1 ? '' : 's'
            } before temporary pause).`,
          )
        }
      }
    } finally {
      setVerifying(false)
    }
  }

  const appendDigit = (digit: string) => {
    if (isThrottled || verifying || pinInput.length >= 8) return
    setPinInput((prev) => `${prev}${digit}`)
    setErrorMessage(null)
  }

  // While initial settings are loading, render a neutral loading shell so protected content never flashes.
  if (settingsQuery.status === 'loading' && !initializedRef.current) {
    return (
      <div className="app-lock-screen" role="status">
        <div className="app-lock-card">
          <span className="loading-state__bar" aria-hidden="true" />
          <p>Preparing TimeInamo...</p>
        </div>
      </div>
    )
  }

  // Unmount protected children completely while locked.
  if (locked && lockEnabled) {
    return (
      <main className="app-lock-screen" aria-labelledby="app-lock-title">
        <div className="app-lock-card">
          <div className="app-lock-card__icon" aria-hidden="true">
            <Lock />
          </div>
          <p className="eyebrow">TimeInamo Privacy Lock</p>
          <h1 id="app-lock-title">Enter your PIN to unlock</h1>
          <p className="app-lock-card__note">
            Active work sessions and breaks continue running safely in local storage while locked.
          </p>

          <form
            className="app-lock-form"
            onSubmit={(event) => {
              event.preventDefault()
              void handleSubmit()
            }}
            noValidate
          >
            <div className="field">
              <label htmlFor="app-lock-pin" className="visually-hidden">
                Local PIN
              </label>
              <input
                id="app-lock-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={8}
                placeholder="Enter 4–8 digit PIN"
                value={pinInput}
                disabled={isThrottled || verifying}
                autoFocus
                onChange={(event) => {
                  const digitsOnly = event.target.value.replace(/\D/g, '').slice(0, 8)
                  setPinInput(digitsOnly)
                  setErrorMessage(null)
                }}
              />
            </div>

            {errorMessage && (
              <p className="field__error" role="alert">
                {errorMessage}
              </p>
            )}

            {isThrottled && (
              <p className="app-lock-card__cooldown" role="status">
                Retry paused for {remainingCooldownSeconds}s.
              </p>
            )}

            <div className="pin-keypad" role="group" aria-label="PIN keypad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  className="pin-keypad__key"
                  disabled={isThrottled || verifying}
                  onClick={() => appendDigit(digit)}
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                className="pin-keypad__key pin-keypad__key--muted"
                disabled={isThrottled || verifying || !pinInput}
                onClick={() => setPinInput('')}
              >
                Clear
              </button>
              <button
                type="button"
                className="pin-keypad__key"
                disabled={isThrottled || verifying}
                onClick={() => appendDigit('0')}
              >
                0
              </button>
              <button
                type="button"
                className="pin-keypad__key pin-keypad__key--muted"
                disabled={isThrottled || verifying || !pinInput}
                aria-label="Backspace"
                onClick={() => setPinInput((prev) => prev.slice(0, -1))}
              >
                <Delete aria-hidden="true" />
              </button>
            </div>

            <Button
              type="submit"
              disabled={isThrottled || verifying || pinInput.length < 4}
              className="app-lock-form__submit"
            >
              <ShieldCheck aria-hidden="true" />
              {verifying ? 'Checking...' : 'Unlock TimeInamo'}
            </Button>
          </form>

          <p className="app-lock-card__disclaimer">
            Local PIN lock is stored only in this browser and cannot be remotely recovered.
          </p>
        </div>
      </main>
    )
  }

  return <>{children}</>
}
