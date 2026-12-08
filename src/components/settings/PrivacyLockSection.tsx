import { AlertTriangle, CheckCircle2, KeyRound, Lock, Shield, ShieldOff } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../ui/Button'
import {
  changeAppLockPin,
  disableAppLock,
  enableAppLock,
  triggerManualAppLock,
  updateAppLockPreferences,
} from '../../services/privacyService'
import type { AppLockMode, AppSettings } from '../../types/domain'
import { isWebCryptoAvailable, validatePinFormat } from '../../utils/appLockCrypto'

interface PrivacyLockSectionProps {
  appSettings: AppSettings
}

const LOCK_MODE_OPTIONS: Array<{ value: AppLockMode; label: string; detail: string }> = [
  { value: 'on-launch', label: 'On app launch', detail: 'Require PIN whenever TimeInamo is opened or reloaded.' },
  { value: 'inactivity-5m', label: 'After 5 minutes of inactivity', detail: 'Auto-lock after 5 minutes without interaction.' },
  { value: 'inactivity-15m', label: 'After 15 minutes of inactivity', detail: 'Auto-lock after 15 minutes without interaction.' },
  { value: 'on-background', label: 'When tab is hidden', detail: 'Auto-lock immediately when switching tabs or minimizing.' },
]

export function PrivacyLockSection({ appSettings }: PrivacyLockSectionProps) {
  const cryptoSupported = isWebCryptoAvailable()
  const isEnabled = Boolean(appSettings.appLockEnabled && appSettings.pinHashBase64)
  const currentMode: AppLockMode = appSettings.appLockMode ?? 'on-launch'
  const hideProfile = Boolean(appSettings.hideSensitiveProfile)

  const [panelMode, setPanelMode] = useState<'idle' | 'enable' | 'change' | 'disable'>('idle')
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [selectedMode, setSelectedMode] = useState<AppLockMode>(currentMode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const resetForm = () => {
    setPanelMode('idle')
    setCurrentPin('')
    setNewPin('')
    setConfirmPin('')
    setError(null)
  }

  const handleEnable = async () => {
    const v = validatePinFormat(newPin)
    if (!v.valid) {
      setError(v.error ?? 'Invalid PIN.')
      return
    }
    if (newPin !== confirmPin) {
      setError('PIN entries do not match.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await enableAppLock(newPin, selectedMode)
      resetForm()
      setNotice('Local PIN app lock enabled.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enable PIN lock.')
    } finally {
      setBusy(false)
    }
  }

  const handleChange = async () => {
    const v = validatePinFormat(newPin)
    if (!v.valid) {
      setError(v.error ?? 'Invalid new PIN.')
      return
    }
    if (newPin !== confirmPin) {
      setError('New PIN entries do not match.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await changeAppLockPin(currentPin, newPin)
      resetForm()
      setNotice('Local PIN updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change PIN.')
    } finally {
      setBusy(false)
    }
  }

  const handleDisable = async () => {
    setBusy(true)
    setError(null)
    try {
      await disableAppLock(currentPin)
      resetForm()
      setNotice('Local PIN app lock disabled.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to disable PIN lock.')
    } finally {
      setBusy(false)
    }
  }

  const handleModeChange = async (mode: AppLockMode) => {
    setNotice(null)
    setError(null)
    try {
      await updateAppLockPreferences({ appLockMode: mode })
      setNotice('Auto-lock preference saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update auto-lock mode.')
    }
  }

  const handleToggleHideProfile = async (checked: boolean) => {
    setNotice(null)
    setError(null)
    try {
      await updateAppLockPreferences({ hideSensitiveProfile: checked })
      setNotice(checked ? 'Personal name hidden on Dashboard greeting.' : 'Personal name shown on Dashboard greeting.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update privacy preference.')
    }
  }

  return (
    <section className="foundation-panel" aria-labelledby="settings-privacy-lock-title">
      <div className="foundation-panel__heading">
        <div>
          <h2 id="settings-privacy-lock-title">Personal privacy &amp; local PIN lock</h2>
          <p>
            Optional local PIN screen to deter casual viewing on a shared device. Active work
            timers and breaks keep running while locked.
          </p>
        </div>
        <span
          className={`history-badge ${
            isEnabled ? 'history-badge--adjusted' : 'history-badge--neutral'
          }`}
        >
          {isEnabled ? 'PIN lock enabled' : 'PIN lock off'}
        </span>
      </div>

      <div className="privacy-lock-body">
        {notice && (
          <p className="attendance-success" role="status">
            <CheckCircle2 aria-hidden="true" />
            <span>{notice}</span>
          </p>
        )}
        {error && (
          <p className="attendance-error" role="alert">
            <AlertTriangle aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        {!cryptoSupported && (
          <p className="settings-policy-note" role="alert">
            <AlertTriangle aria-hidden="true" />
            <span>
              Web Crypto API is unavailable in this browser context (for example, an insecure HTTP
              origin), so local PIN hashing cannot be enabled here.
            </span>
          </p>
        )}

        <div className="settings-toggle-row">
          <label className="settings-checkbox-label">
            <input
              type="checkbox"
              checked={hideProfile}
              onChange={(event) => void handleToggleHideProfile(event.target.checked)}
            />
            <span>
              <strong>Hide personal name on Dashboard greeting</strong>
              <small>Shows a generic greeting instead of your name for shoulder-surfing privacy.</small>
            </span>
          </label>
        </div>

      {isEnabled && panelMode === 'idle' && (
        <div className="privacy-lock-controls">
          <div className="field">
            <label htmlFor="app-lock-mode-select">Auto-lock behavior</label>
            <select
              id="app-lock-mode-select"
              value={currentMode}
              onChange={(event) => void handleModeChange(event.target.value as AppLockMode)}
            >
              {LOCK_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="field__hint">
              {LOCK_MODE_OPTIONS.find((opt) => opt.value === currentMode)?.detail}
            </p>
          </div>

          <div className="history-row-actions">
            <Button variant="secondary" onClick={triggerManualAppLock}>
              <Lock aria-hidden="true" /> Lock now
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setError(null)
                setNotice(null)
                setPanelMode('change')
              }}
            >
              <KeyRound aria-hidden="true" /> Change PIN
            </Button>
            <Button
              variant="quiet"
              onClick={() => {
                setError(null)
                setNotice(null)
                setPanelMode('disable')
              }}
            >
              <ShieldOff aria-hidden="true" /> Disable PIN
            </Button>
          </div>
        </div>
      )}

      {!isEnabled && panelMode === 'idle' && (
        <div className="history-row-actions">
          <Button
            variant="secondary"
            disabled={!cryptoSupported}
            onClick={() => {
              setError(null)
              setNotice(null)
              setSelectedMode(currentMode)
              setPanelMode('enable')
            }}
          >
            <Shield aria-hidden="true" /> Enable local PIN lock
          </Button>
        </div>
      )}

      {panelMode === 'enable' && (
        <div className="privacy-pin-form">
          <div className="settings-grid">
            <div className="field">
              <label htmlFor="pin-new">New PIN (4–8 digits)</label>
              <input
                id="pin-new"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </div>
            <div className="field">
              <label htmlFor="pin-confirm">Confirm PIN</label>
              <input
                id="pin-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={confirmPin}
                onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="pin-initial-mode">Auto-lock behavior</label>
            <select
              id="pin-initial-mode"
              value={selectedMode}
              onChange={(event) => setSelectedMode(event.target.value as AppLockMode)}
            >
              {LOCK_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="history-row-actions">
            <Button onClick={() => void handleEnable()} disabled={busy}>
              <Shield aria-hidden="true" /> {busy ? 'Enabling...' : 'Save & enable PIN'}
            </Button>
            <Button variant="quiet" onClick={resetForm} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {panelMode === 'change' && (
        <div className="privacy-pin-form">
          <div className="settings-grid">
            <div className="field">
              <label htmlFor="pin-current">Current PIN</label>
              <input
                id="pin-current"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={8}
                value={currentPin}
                onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </div>
            <div className="field">
              <label htmlFor="pin-change-new">New PIN (4–8 digits)</label>
              <input
                id="pin-change-new"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={newPin}
                onChange={(event) => setNewPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </div>
            <div className="field">
              <label htmlFor="pin-change-confirm">Confirm new PIN</label>
              <input
                id="pin-change-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={8}
                value={confirmPin}
                onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </div>
          </div>
          <div className="history-row-actions">
            <Button onClick={() => void handleChange()} disabled={busy}>
              {busy ? 'Updating...' : 'Update PIN'}
            </Button>
            <Button variant="quiet" onClick={resetForm} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {panelMode === 'disable' && (
        <div className="privacy-pin-form">
          <div className="field">
            <label htmlFor="pin-disable-current">Enter current PIN to disable lock</label>
            <input
              id="pin-disable-current"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={8}
              value={currentPin}
              onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
            />
          </div>
          <div className="history-row-actions">
            <Button onClick={() => void handleDisable()} disabled={busy || !currentPin}>
              {busy ? 'Disabling...' : 'Confirm disable PIN'}
            </Button>
            <Button variant="quiet" onClick={resetForm} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

        <p className="settings-policy-note">
          <Shield aria-hidden="true" />
          <span>
            <strong>Honest privacy disclosure:</strong> Your PIN is stored locally as a salted
            PBKDF2-SHA256 hash (never plaintext). This lock deters casual viewing on a shared device
            but does <strong>not</strong> encrypt IndexedDB records against someone with browser
            DevTools or device file-system access. Because TimeInamo has no cloud account, forgotten
            PINs cannot be remotely recovered—keep a regular backup before enabling.
          </span>
        </p>
      </div>
    </section>
  )
}
