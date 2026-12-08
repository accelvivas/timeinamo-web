import { AlertTriangle, CheckCircle2, CloudOff, RotateCcw, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../ui/Button'
import { DialogShell } from '../ui/DialogShell'
import { useDexieLiveQuery } from '../../hooks/useDexieLiveQuery'
import {
  getAvailableCategoryNames,
  listJournalCategories,
  listJournalTemplates,
} from '../../services/journalOrganizationService'
import {
  deleteJournalDraft,
  getJournalDraft,
  JournalConflictError,
  JournalOperationError,
  listLinkableSessions,
  NEW_JOURNAL_DRAFT_ID,
  saveJournalDraft,
  saveJournalEntry,
} from '../../services/journalService'
import type { ActivityLog, AttendanceSession, EntityId, JournalTemplate } from '../../types/domain'
import {
  formatDateKey,
  formatInstant,
  formatTimeInZone,
  getLocalDateKey,
} from '../../utils/dateTime'
import {
  JOURNAL_DESCRIPTION_MAX_LENGTH,
  JOURNAL_NOTES_MAX_LENGTH,
  JOURNAL_TITLE_MAX_LENGTH,
  validateJournalInput,
} from '../../utils/journalValidation'

interface JournalEditorDialogProps {
  open: boolean
  profileId: EntityId
  timezone: string
  timeFormat?: '12-hour' | '24-hour'
  editingLog: ActivityLog | null
  onClose: () => void
  onSaved: (savedLog: ActivityLog, mode: 'created' | 'updated') => void
}

type DraftStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

const AUTOSAVE_DEBOUNCE_MS = 500

export function JournalEditorDialog({
  open,
  profileId,
  timezone,
  timeFormat,
  editingLog,
  onClose,
  onSaved,
}: JournalEditorDialogProps) {
  const draftId = editingLog ? editingLog.id : NEW_JOURNAL_DRAFT_ID
  const defaultDate = getLocalDateKey(Date.now(), timezone)

  const [activityDate, setActivityDate] = useState(defaultDate)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [notes, setNotes] = useState('')
  const [category, setCategory] = useState('')
  const [attendanceSessionId, setAttendanceSessionId] = useState('')
  const [pendingTemplate, setPendingTemplate] = useState<JournalTemplate | null>(null)
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | undefined>(undefined)

  const [restoredDraftAt, setRestoredDraftAt] = useState<string | null>(null)
  const [draftStatus, setDraftStatus] = useState<DraftStatus>('idle')
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [conflictLog, setConflictLog] = useState<ActivityLog | null>(null)
  const [saving, setSaving] = useState(false)
  const [hydratedKey, setHydratedKey] = useState<string | null>(null)

  const saveLockRef = useRef(false)
  const latestFormRef = useRef({
    activityDate,
    title,
    description,
    notes,
    category,
    attendanceSessionId,
    expectedUpdatedAt,
    dirty: false,
  })

  // Keep latest form values accessible to pagehide/visibilitychange flush handlers.
  useEffect(() => {
    latestFormRef.current = {
      activityDate,
      title,
      description,
      notes,
      category,
      attendanceSessionId,
      expectedUpdatedAt,
      dirty: draftStatus === 'dirty',
    }
  }, [activityDate, title, description, notes, category, attendanceSessionId, expectedUpdatedAt, draftStatus])

  // Load initial state (restoring any saved IndexedDB draft if present).
  useEffect(() => {
    if (!open) {
      setHydratedKey(null)
      setFieldErrors({})
      setSubmitError(null)
      setConflictLog(null)
      return
    }

    const sessionKey = `${draftId}:${editingLog?.updatedAt ?? 'new'}`
    if (hydratedKey === sessionKey) return

    let cancelled = false
    void (async () => {
      try {
        const existingDraft = await getJournalDraft(draftId)
        if (cancelled) return

        if (existingDraft && existingDraft.profileId === profileId) {
          setActivityDate(existingDraft.activityDate)
          setTitle(existingDraft.title)
          setDescription(existingDraft.description)
          setNotes(existingDraft.notes)
          setCategory(existingDraft.category ?? '')
          setAttendanceSessionId(existingDraft.attendanceSessionId ?? '')
          setExpectedUpdatedAt(existingDraft.baseUpdatedAt ?? editingLog?.updatedAt)
          setRestoredDraftAt(existingDraft.savedAt)
          setDraftStatus('saved')
          setDraftSavedAt(existingDraft.savedAt)
        } else if (editingLog) {
          setActivityDate(editingLog.activityDate)
          setTitle(editingLog.title)
          setDescription(editingLog.description)
          setNotes(editingLog.notes)
          setCategory(editingLog.category ?? '')
          setAttendanceSessionId(editingLog.attendanceSessionId ?? '')
          setExpectedUpdatedAt(editingLog.updatedAt)
          setRestoredDraftAt(null)
          setDraftStatus('idle')
          setDraftSavedAt(null)
        } else {
          setActivityDate(getLocalDateKey(Date.now(), timezone))
          setTitle('')
          setDescription('')
          setNotes('')
          setCategory('')
          setAttendanceSessionId('')
          setExpectedUpdatedAt(undefined)
          setRestoredDraftAt(null)
          setDraftStatus('idle')
          setDraftSavedAt(null)
        }
        setFieldErrors({})
        setSubmitError(null)
        setConflictLog(null)
        setHydratedKey(sessionKey)
      } catch (err) {
        console.error('Could not load journal draft.', err)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [open, draftId, editingLog, profileId, timezone, hydratedKey])

  // Debounced offline IndexedDB autosave whenever form fields change.
  useEffect(() => {
    if (!open || !hydratedKey || draftStatus !== 'dirty' || saving) return

    const timer = window.setTimeout(() => {
      setDraftStatus('saving')
      void saveJournalDraft({
        id: draftId,
        profileId,
        targetLogId: editingLog?.id,
        activityDate,
        title,
        description,
        notes,
        category: category || undefined,
        attendanceSessionId: attendanceSessionId || undefined,
        baseUpdatedAt: expectedUpdatedAt,
      })
        .then((saved) => {
          setDraftStatus('saved')
          setDraftSavedAt(saved.savedAt)
        })
        .catch((err) => {
          console.error('Failed to autosave journal draft.', err)
          setDraftStatus('error')
        })
    }, AUTOSAVE_DEBOUNCE_MS)

    return () => window.clearTimeout(timer)
  }, [
    open,
    hydratedKey,
    draftStatus,
    saving,
    draftId,
    profileId,
    editingLog?.id,
    activityDate,
    title,
    description,
    notes,
    category,
    attendanceSessionId,
    expectedUpdatedAt,
  ])

  // Flush dirty draft immediately on tab hide or page unload / SW refresh.
  useEffect(() => {
    if (!open || !hydratedKey) return

    const flushDraft = () => {
      const current = latestFormRef.current
      if (!current.dirty) return
      void saveJournalDraft({
        id: draftId,
        profileId,
        targetLogId: editingLog?.id,
        activityDate: current.activityDate,
        title: current.title,
        description: current.description,
        notes: current.notes,
        category: current.category || undefined,
        attendanceSessionId: current.attendanceSessionId || undefined,
        baseUpdatedAt: current.expectedUpdatedAt,
      }).catch(() => undefined)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushDraft()
    }

    window.addEventListener('pagehide', flushDraft)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      window.removeEventListener('pagehide', flushDraft)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [open, hydratedKey, draftId, profileId, editingLog?.id])

  const categoriesQuery = useDexieLiveQuery(
    async () => (open ? listJournalCategories(profileId) : []),
    [open, profileId],
  )
  const templatesQuery = useDexieLiveQuery(
    async () => (open && !editingLog ? listJournalTemplates(profileId) : []),
    [open, profileId, editingLog],
  )
  const availableCategories = getAvailableCategoryNames(
    categoriesQuery.status === 'ready' ? categoriesQuery.value : [],
  )
  const availableTemplates = templatesQuery.status === 'ready' ? templatesQuery.value : []

  const applyTemplateNow = (tpl: JournalTemplate) => {
    setTitle(tpl.defaultTitle)
    setDescription(tpl.defaultDescription)
    setNotes(tpl.defaultNotes)
    if (tpl.defaultCategory) setCategory(tpl.defaultCategory)
    setPendingTemplate(null)
    markDirty()
  }

  const handleSelectTemplate = (templateId: string) => {
    const tpl = availableTemplates.find((item) => item.id === templateId)
    if (!tpl) return
    const hasExistingText = Boolean(title.trim() || description.trim() || notes.trim())
    if (hasExistingText) {
      setPendingTemplate(tpl)
    } else {
      applyTemplateNow(tpl)
    }
  }

  const sessionsQuery = useDexieLiveQuery(
    async () =>
      open
        ? listLinkableSessions(profileId, activityDate, attendanceSessionId || undefined)
        : [],
    [open, profileId, activityDate, attendanceSessionId],
  )
  const linkableSessions: AttendanceSession[] =
    sessionsQuery.status === 'ready' ? sessionsQuery.value : []

  const markDirty = () => {
    setDraftStatus('dirty')
    setSubmitError(null)
  }

  const handleDiscardDraft = async () => {
    try {
      await deleteJournalDraft(draftId)
    } catch (err) {
      console.error('Failed to clear journal draft.', err)
    }
    if (editingLog) {
      setActivityDate(editingLog.activityDate)
      setTitle(editingLog.title)
      setDescription(editingLog.description)
      setNotes(editingLog.notes)
      setCategory(editingLog.category ?? '')
      setAttendanceSessionId(editingLog.attendanceSessionId ?? '')
      setExpectedUpdatedAt(editingLog.updatedAt)
    } else {
      setActivityDate(getLocalDateKey(Date.now(), timezone))
      setTitle('')
      setDescription('')
      setNotes('')
      setCategory('')
      setAttendanceSessionId('')
      setExpectedUpdatedAt(undefined)
    }
    setPendingTemplate(null)
    setRestoredDraftAt(null)
    setDraftSavedAt(null)
    setDraftStatus('idle')
    setFieldErrors({})
    setSubmitError(null)
    setConflictLog(null)
  }

  const handleLoadLatestConflict = async () => {
    if (!conflictLog) return
    await deleteJournalDraft(draftId).catch(() => undefined)
    setActivityDate(conflictLog.activityDate)
    setTitle(conflictLog.title)
    setDescription(conflictLog.description)
    setNotes(conflictLog.notes)
    setCategory(conflictLog.category ?? '')
    setAttendanceSessionId(conflictLog.attendanceSessionId ?? '')
    setExpectedUpdatedAt(conflictLog.updatedAt)
    setConflictLog(null)
    setRestoredDraftAt(null)
    setDraftSavedAt(null)
    setDraftStatus('idle')
    setSubmitError(null)
    setFieldErrors({})
  }

  const handleSave = async (forceOverwrite = false) => {
    if (saveLockRef.current || saving) return

    const validation = validateJournalInput({ activityDate, title, description, notes })
    if (!validation.valid) {
      setFieldErrors(validation.errors)
      setSubmitError(Object.values(validation.errors)[0] ?? 'Please fix the highlighted fields.')
      return
    }

    saveLockRef.current = true
    setSaving(true)
    setFieldErrors({})
    setSubmitError(null)
    if (forceOverwrite) setConflictLog(null)

    const requestId = crypto.randomUUID()
    try {
      const saved = await saveJournalEntry({
        profileId,
        logId: editingLog?.id,
        activityDate,
        title,
        description,
        notes,
        category: category || undefined,
        attendanceSessionId: attendanceSessionId || undefined,
        expectedUpdatedAt,
        forceOverwrite,
        draftId,
        clientRequestId: requestId,
      })
      onSaved(saved, editingLog ? 'updated' : 'created')
    } catch (error) {
      if (error instanceof JournalConflictError) {
        setConflictLog(error.latestLog)
        setSubmitError(error.message)
      } else if (error instanceof JournalOperationError) {
        setFieldErrors(error.fieldErrors)
        setSubmitError(error.message)
      } else {
        console.error('Failed to save journal entry.', error)
        setSubmitError(
          'Could not save this journal entry to local storage. Your local draft is preserved—please try again.',
        )
      }
    } finally {
      saveLockRef.current = false
      setSaving(false)
    }
  }

  const formatSessionOption = (session: AttendanceSession) => {
    const start = formatTimeInZone(session.timeIn, timezone, timeFormat)
    const end = session.timeOut ? formatTimeInZone(session.timeOut, timezone, timeFormat) : 'In progress'
    return `${formatDateKey(session.workDate)} · ${start} – ${end}`
  }

  return (
    <DialogShell
      open={open}
      size="wide"
      title={editingLog ? 'Edit journal entry' : 'New journal entry'}
      description="Plain-text personal work notes stored locally in this browser. Saving journal notes never alters your attendance hours."
      disableClose={saving}
      onClose={() => {
        if (!saving) onClose()
      }}
    >
      <form
        className="journal-editor"
        onSubmit={(event) => {
          event.preventDefault()
          void handleSave(false)
        }}
        noValidate
      >
        {restoredDraftAt && (
          <div className="journal-draft-banner" role="status">
            <div>
              <strong>Local draft restored</strong>
              <p>
                Recovered unsaved text from {formatInstant(restoredDraftAt, timezone, timeFormat)}.
              </p>
            </div>
            <Button variant="quiet" onClick={handleDiscardDraft} disabled={saving}>
              <RotateCcw aria-hidden="true" /> Discard draft
            </Button>
          </div>
        )}

        {conflictLog && (
          <div className="journal-conflict-banner" role="alert">
            <AlertTriangle aria-hidden="true" />
            <div>
              <strong>Edit conflict detected</strong>
              <p>
                This entry was updated in another tab on{' '}
                {formatInstant(conflictLog.updatedAt, timezone, timeFormat)} (title: &ldquo;
                {conflictLog.title}&rdquo;). Choose whether to load that version or overwrite it
                with your edits.
              </p>
              <div className="journal-conflict-actions">
                <Button variant="secondary" onClick={handleLoadLatestConflict} disabled={saving}>
                  Load latest saved version
                </Button>
                <Button variant="danger" onClick={() => void handleSave(true)} disabled={saving}>
                  Overwrite with my changes
                </Button>
              </div>
            </div>
          </div>
        )}

        {!editingLog && availableTemplates.length > 0 && (
          <div className="field field--full">
            <label htmlFor="journal-template-select">Start from a reusable template (optional)</label>
            <select
              id="journal-template-select"
              value=""
              onChange={(event) => handleSelectTemplate(event.target.value)}
            >
              <option value="">Choose a template to prefill fields...</option>
              {availableTemplates.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {pendingTemplate && (
          <div className="journal-draft-banner" role="alert">
            <div>
              <strong>Replace current draft text with &ldquo;{pendingTemplate.name}&rdquo;?</strong>
              <p>Applying this template will overwrite your current unsaved title and description.</p>
            </div>
            <div className="journal-draft-banner__actions">
              <Button variant="quiet" onClick={() => setPendingTemplate(null)}>
                Keep my text
              </Button>
              <Button variant="secondary" onClick={() => applyTemplateNow(pendingTemplate)}>
                Apply template
              </Button>
            </div>
          </div>
        )}

        <div className="journal-form-grid">
          <div className="field">
            <label htmlFor="journal-date">Local date</label>
            <input
              id="journal-date"
              type="date"
              value={activityDate}
              aria-invalid={Boolean(fieldErrors.activityDate)}
              onChange={(event) => {
                setActivityDate(event.target.value)
                markDirty()
              }}
            />
            {fieldErrors.activityDate ? (
              <p className="field__support field__support--error">{fieldErrors.activityDate}</p>
            ) : (
              <p className="field__support">Grouped by local date ({timezone}).</p>
            )}
          </div>

          <div className="field">
            <label htmlFor="journal-session">Linked attendance session (optional)</label>
            <select
              id="journal-session"
              value={attendanceSessionId}
              aria-invalid={Boolean(fieldErrors.attendanceSessionId)}
              onChange={(event) => {
                setAttendanceSessionId(event.target.value)
                markDirty()
              }}
            >
              <option value="">None (standalone entry)</option>
              {linkableSessions.map((session) => (
                <option key={session.id} value={session.id}>
                  {formatSessionOption(session)}
                </option>
              ))}
            </select>
            {fieldErrors.attendanceSessionId ? (
              <p className="field__support field__support--error">
                {fieldErrors.attendanceSessionId}
              </p>
            ) : (
              <p className="field__support">
                Optional reference only; editing journal text never changes hours.
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="journal-category">Category (optional)</label>
            <select
              id="journal-category"
              value={category}
              onChange={(event) => {
                setCategory(event.target.value)
                markDirty()
              }}
            >
              <option value="">Uncategorized</option>
              {availableCategories.map((catName) => (
                <option key={catName} value={catName}>
                  {catName}
                </option>
              ))}
              {category && !availableCategories.includes(category) && (
                <option value={category}>{category}</option>
              )}
            </select>
            <p className="field__support">Organizes entries and accomplishment reports.</p>
          </div>
        </div>

        <div className="field field--full">
          <label htmlFor="journal-title">Activity title</label>
          <input
            id="journal-title"
            type="text"
            maxLength={JOURNAL_TITLE_MAX_LENGTH}
            placeholder="e.g., Completed API integration and wrote documentation"
            value={title}
            aria-invalid={Boolean(fieldErrors.title)}
            onChange={(event) => {
              setTitle(event.target.value)
              markDirty()
            }}
          />
          <p className={fieldErrors.title ? 'field__support field__support--error' : 'field__support'}>
            {fieldErrors.title ?? `${title.length}/${JOURNAL_TITLE_MAX_LENGTH} characters. Required.`}
          </p>
        </div>

        <div className="field field--full">
          <label htmlFor="journal-description">Summary / work completed</label>
          <textarea
            id="journal-description"
            rows={4}
            maxLength={JOURNAL_DESCRIPTION_MAX_LENGTH}
            placeholder="Describe what you worked on, tasks completed, or progress made..."
            value={description}
            aria-invalid={Boolean(fieldErrors.description)}
            onChange={(event) => {
              setDescription(event.target.value)
              markDirty()
            }}
          />
          <p
            className={
              fieldErrors.description ? 'field__support field__support--error' : 'field__support'
            }
          >
            {fieldErrors.description ??
              `${description.length}/${JOURNAL_DESCRIPTION_MAX_LENGTH} characters. Saved as plain text.`}
          </p>
        </div>

        <div className="field field--full">
          <label htmlFor="journal-notes">Additional notes (optional)</label>
          <textarea
            id="journal-notes"
            rows={3}
            maxLength={JOURNAL_NOTES_MAX_LENGTH}
            placeholder="Blockers, lessons learned, or follow-ups for next shift..."
            value={notes}
            aria-invalid={Boolean(fieldErrors.notes)}
            onChange={(event) => {
              setNotes(event.target.value)
              markDirty()
            }}
          />
          <p className={fieldErrors.notes ? 'field__support field__support--error' : 'field__support'}>
            {fieldErrors.notes ?? `${notes.length}/${JOURNAL_NOTES_MAX_LENGTH} characters.`}
          </p>
        </div>

        {submitError && !conflictLog && (
          <div className="form-error" role="alert">
            <AlertTriangle aria-hidden="true" />
            <p>{submitError}</p>
          </div>
        )}

        <div className="journal-editor__footer">
          <span className="journal-draft-status" role="status" aria-live="polite">
            {draftStatus === 'saving' && (
              <>
                <CloudOff aria-hidden="true" /> Saving draft locally...
              </>
            )}
            {draftStatus === 'dirty' && (
              <>
                <CloudOff aria-hidden="true" /> Unsaved changes (autosaves locally)...
              </>
            )}
            {draftStatus === 'saved' && draftSavedAt && (
              <>
                <CheckCircle2 aria-hidden="true" /> Draft saved locally in this browser at{' '}
                {formatTimeInZone(draftSavedAt, timezone, timeFormat)}
              </>
            )}
            {draftStatus === 'error' && (
              <>
                <AlertTriangle aria-hidden="true" /> Draft could not be saved locally.
              </>
            )}
            {draftStatus === 'idle' && (
              <>
                <CloudOff aria-hidden="true" /> Offline-ready: drafts autosave locally in this
                browser.
              </>
            )}
          </span>

          <div className="dialog-choice-actions">
            {(draftStatus === 'saved' || draftStatus === 'dirty') && (
              <Button variant="quiet" onClick={handleDiscardDraft} disabled={saving}>
                Discard draft
              </Button>
            )}
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              <Save aria-hidden="true" />
              {saving ? 'Saving...' : editingLog ? 'Save changes' : 'Save entry'}
            </Button>
          </div>
        </div>
      </form>
    </DialogShell>
  )
}
