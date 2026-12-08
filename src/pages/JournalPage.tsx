import {
  AlertTriangle,
  BookOpenText,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileEdit,
  FilterX,
  Info,
  Plus,
  Search,
  Tag,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { JournalEditorDialog } from '../components/journal/JournalEditorDialog'
import { JournalOrganizationDialog } from '../components/journal/JournalOrganizationDialog'
import { Button } from '../components/ui/Button'
import { DeleteRecordDialog } from '../components/ui/DeleteRecordDialog'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'
import { database } from '../database/database'
import { useDexieLiveQuery } from '../hooks/useDexieLiveQuery'
import {
  getAvailableCategoryNames,
  listJournalCategories,
} from '../services/journalOrganizationService'
import {
  DEFAULT_JOURNAL_PAGE_SIZE,
  deleteJournalDraft,
  deleteJournalEntry,
  getJournalDraft,
  NEW_JOURNAL_DRAFT_ID,
  queryJournalEntries,
  type JournalSortOrder,
} from '../services/journalService'
import type { ActivityLog } from '../types/domain'
import { formatDateKey, formatInstant, formatTimeInZone } from '../utils/dateTime'
import { buildJournalPreview, groupJournalEntriesByDate } from '../utils/journalValidation'

export function JournalPage() {
  const [keyword, setKeyword] = useState('')
  const [debouncedKeyword, setDebouncedKeyword] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [sortOrder, setSortOrder] = useState<JournalSortOrder>('newest')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)

  const [editorOpen, setEditorOpen] = useState(false)
  const [orgOpen, setOrgOpen] = useState(false)
  const [editingLog, setEditingLog] = useState<ActivityLog | null>(null)
  const [deletingLog, setDeletingLog] = useState<ActivityLog | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedKeyword(keyword), 250)
    return () => window.clearTimeout(timer)
  }, [keyword])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 3000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const contextQuery = useDexieLiveQuery(async () => {
    const profile = await database.profiles.orderBy('createdAt').first()
    if (!profile) return undefined
    const settings = await database.workSettings.where('profileId').equals(profile.id).first()
    const appSettings = await database.appSettings.get('app')
    const newDraft = await getJournalDraft(NEW_JOURNAL_DRAFT_ID)
    return {
      profile,
      settings,
      appSettings,
      newDraft: newDraft?.profileId === profile.id ? newDraft : undefined,
    }
  }, [])

  const profileId = contextQuery.status === 'ready' ? contextQuery.value?.profile.id : undefined

  const categoriesQuery = useDexieLiveQuery(
    async () => (profileId ? listJournalCategories(profileId) : []),
    [profileId],
  )
  const availableCategories = getAvailableCategoryNames(
    categoriesQuery.status === 'ready' ? categoriesQuery.value : [],
  )

  const entriesQuery = useDexieLiveQuery(
    async () =>
      profileId
        ? queryJournalEntries({
            profileId,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            keyword: debouncedKeyword || undefined,
            category: categoryFilter,
            sortOrder,
            page,
            pageSize: DEFAULT_JOURNAL_PAGE_SIZE,
          })
        : undefined,
    [profileId, fromDate, toDate, debouncedKeyword, categoryFilter, sortOrder, page],
  )

  if (contextQuery.status === 'loading') {
    return (
      <section className="loading-state" role="status">
        <span className="loading-state__bar" aria-hidden="true" />
        <span>Loading journal...</span>
      </section>
    )
  }

  if (contextQuery.status === 'error' || !contextQuery.value?.settings) {
    return (
      <section className="boundary-state" role="alert">
        <AlertTriangle aria-hidden="true" />
        <h1>Journal is unavailable</h1>
        <p>Your local profile or work settings could not be read. No journal data was changed.</p>
      </section>
    )
  }

  const { profile, settings, appSettings, newDraft } = contextQuery.value
  const timeFormat = appSettings?.preferredTimeFormat
  const hasActiveFilters = Boolean(
    keyword.trim() || fromDate || toDate || categoryFilter !== 'all' || sortOrder !== 'newest',
  )
  const data = entriesQuery.status === 'ready' ? entriesQuery.value : undefined
  const grouped = data
    ? groupJournalEntriesByDate(
        data.items.map((item) => ({
          ...item,
          activityDate: item.log.activityDate,
        })),
      )
    : []

  const rangeStart = data && data.totalCount > 0 ? (data.page - 1) * data.pageSize + 1 : 0
  const rangeEnd = data ? Math.min(data.totalCount, data.page * data.pageSize) : 0

  const openNewEntry = () => {
    setNotice(null)
    setEditingLog(null)
    setEditorOpen(true)
  }

  const openEditEntry = (log: ActivityLog) => {
    setNotice(null)
    setEditingLog(log)
    setEditorOpen(true)
  }

  const resetFilters = () => {
    setKeyword('')
    setDebouncedKeyword('')
    setCategoryFilter('all')
    setSortOrder('newest')
    setFromDate('')
    setToDate('')
    setPage(1)
  }

  const handleDiscardNewDraft = async () => {
    await deleteJournalDraft(NEW_JOURNAL_DRAFT_ID).catch(() => undefined)
    setNotice('Unsaved draft discarded.')
  }

  return (
    <div className="page-stack">
      <div className="journal-page-header">
        <PageSectionHeader
          eyebrow="Personal work diary"
          title="Journal"
          description="Keep plain-text daily activity summaries for personal work and OJT records. Stored locally in this browser."
        />
        <div className="history-export-actions">
          <Button variant="secondary" onClick={() => setOrgOpen(true)}>
            <Tag aria-hidden="true" /> Categories &amp; Templates
          </Button>
          <Button onClick={openNewEntry}>
            <Plus aria-hidden="true" /> {newDraft ? 'Resume draft' : 'New entry'}
          </Button>
        </div>
      </div>

      {newDraft && !editorOpen && (
        <div className="journal-draft-banner" role="status">
          <div>
            <strong>Unsaved new entry draft</strong>
            <p>
              Saved locally at {formatInstant(newDraft.savedAt, settings.timezone, timeFormat)}
              {newDraft.title.trim() ? ` · “${newDraft.title.trim()}”` : ''}.
            </p>
          </div>
          <div className="journal-draft-banner__actions">
            <Button variant="quiet" onClick={handleDiscardNewDraft}>
              Discard
            </Button>
            <Button variant="secondary" onClick={openNewEntry}>
              Resume draft
            </Button>
          </div>
        </div>
      )}

      {notice && (
        <p className="attendance-success journal-notice" role="status">
          <CheckCircle2 aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}

      <section className="history-panel" aria-labelledby="journal-index-title">
        <div className="history-panel__header">
          <div>
            <p className="attendance-control__label">Daily activity log</p>
            <h2 id="journal-index-title">Journal entries</h2>
            <p className="history-panel__subtitle">
              Grouped by local date ({settings.timezone}). Multiple entries per day are supported.
            </p>
          </div>
        </div>

        <div className="history-filters" role="region" aria-label="Filter journal entries">
          <div className="history-filter-field journal-search-field">
            <label htmlFor="journal-filter-keyword">Keyword</label>
            <div className="journal-search-input">
              <Search aria-hidden="true" />
              <input
                id="journal-filter-keyword"
                type="search"
                placeholder="Search title, summary, or notes"
                value={keyword}
                onChange={(event) => {
                  setKeyword(event.target.value)
                  setPage(1)
                }}
              />
            </div>
          </div>

          <div className="history-filter-field">
            <label htmlFor="journal-filter-category">Category</label>
            <select
              id="journal-filter-category"
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value)
                setPage(1)
              }}
            >
              <option value="all">All categories</option>
              <option value="uncategorized">Uncategorized</option>
              {availableCategories.map((catName) => (
                <option key={catName} value={catName}>
                  {catName}
                </option>
              ))}
            </select>
          </div>

          <div className="history-filter-field">
            <label htmlFor="journal-filter-sort">Sort</label>
            <select
              id="journal-filter-sort"
              value={sortOrder}
              onChange={(event) => {
                setSortOrder(event.target.value as JournalSortOrder)
                setPage(1)
              }}
            >
              <option value="newest">Most recent first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>

          <div className="history-filter-field">
            <label htmlFor="journal-filter-from">From date</label>
            <input
              id="journal-filter-from"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value)
                setPage(1)
              }}
            />
          </div>

          <div className="history-filter-field">
            <label htmlFor="journal-filter-to">To date</label>
            <input
              id="journal-filter-to"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value)
                setPage(1)
              }}
            />
          </div>

          {hasActiveFilters && (
            <div className="history-filter-reset">
              <Button variant="quiet" onClick={resetFilters}>
                <FilterX aria-hidden="true" /> Clear filters
              </Button>
            </div>
          )}
        </div>

        {entriesQuery.status === 'loading' && (
          <div className="history-state" role="status">
            <span className="loading-state__bar" aria-hidden="true" />
            <span>Loading journal entries...</span>
          </div>
        )}

        {entriesQuery.status === 'error' && (
          <div className="history-state" role="alert">
            <p>Journal entries could not be read from local storage.</p>
          </div>
        )}

        {data?.hasInvalidDateRange && (
          <div className="history-empty" role="status">
            <BookOpenText aria-hidden="true" />
            <div>
              <h3>Invalid date range</h3>
              <p>
                The &ldquo;From date&rdquo; is later than the &ldquo;To date&rdquo;. Adjust or clear
                the date range to view entries.
              </p>
            </div>
            <Button variant="secondary" onClick={resetFilters}>
              Clear filters
            </Button>
          </div>
        )}

        {data && !data.hasInvalidDateRange && data.items.length === 0 && (
          <div className="history-empty" role="status">
            <BookOpenText aria-hidden="true" />
            <div>
              <h3>{hasActiveFilters ? 'No records match your search.' : 'No journal entries yet'}</h3>
              <p>
                {hasActiveFilters
                  ? 'Try another keyword, widen your date range, or clear filters.'
                  : 'Record what you accomplished today. Entries are saved as plain text locally and never modify your work hours.'}
              </p>
            </div>
            {hasActiveFilters ? (
              <Button variant="secondary" onClick={resetFilters}>
                Clear filters
              </Button>
            ) : (
              <Button onClick={openNewEntry}>
                <Plus aria-hidden="true" /> Create first entry
              </Button>
            )}
          </div>
        )}

        {data && grouped.length > 0 && (
          <>
            <div className="journal-groups">
              {grouped.map((group) => (
                <section
                  key={group.date}
                  className="journal-date-group"
                  aria-labelledby={`journal-date-${group.date}`}
                >
                  <header className="journal-date-group__header">
                    <h3 id={`journal-date-${group.date}`}>{formatDateKey(group.date)}</h3>
                    <span className="history-badge history-badge--neutral">
                      {group.entries.length} {group.entries.length === 1 ? 'entry' : 'entries'}
                    </span>
                  </header>

                  <ul className="journal-entry-list">
                    {group.entries.map(({ log, linkedSession, hasLocalDraft }) => (
                      <li key={log.id} className="journal-entry-card">
                        <div className="journal-entry-card__body">
                          <div className="journal-entry-card__title-row">
                            <h4>{log.title}</h4>
                            {log.category && (
                              <span className="history-badge history-badge--manual">
                                {log.category}
                              </span>
                            )}
                            {hasLocalDraft && (
                              <span className="history-badge history-badge--warning">
                                Unsaved edit draft
                              </span>
                            )}
                          </div>
                          <p className="journal-entry-card__preview">
                            {buildJournalPreview(log.description, log.notes)}
                          </p>
                          <div className="journal-entry-card__meta">
                            <span>
                              Updated {formatInstant(log.updatedAt, settings.timezone, timeFormat)}
                            </span>
                            {linkedSession && (
                              <span className="journal-session-pill">
                                <Clock3 aria-hidden="true" />
                                {formatTimeInZone(linkedSession.timeIn, settings.timezone, timeFormat)}{' '}
                                –{' '}
                                {linkedSession.timeOut
                                  ? formatTimeInZone(
                                      linkedSession.timeOut,
                                      settings.timezone,
                                      timeFormat,
                                    )
                                  : 'In progress'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="journal-entry-card__actions">
                          <Button variant="secondary" onClick={() => openEditEntry(log)}>
                            <FileEdit aria-hidden="true" />
                            {hasLocalDraft ? 'Resume' : 'Edit'}
                          </Button>
                          <Button
                            variant="quiet"
                            className="button--delete"
                            onClick={() => setDeletingLog(log)}
                            aria-label={`Delete ${log.title}`}
                          >
                            <Trash2 aria-hidden="true" /> Delete
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            <div className="history-pagination">
              <span>
                Showing {rangeStart}–{rangeEnd} of {data.totalCount} entr
                {data.totalCount === 1 ? 'y' : 'ies'}
              </span>
              <div className="history-pagination__controls">
                <Button
                  variant="secondary"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={data.page <= 1}
                >
                  <ChevronLeft aria-hidden="true" /> Previous
                </Button>
                <span className="history-pagination__page">
                  Page {data.page} of {data.totalPages}
                </span>
                <Button
                  variant="secondary"
                  onClick={() => setPage((current) => Math.min(data.totalPages, current + 1))}
                  disabled={data.page >= data.totalPages}
                >
                  Next <ChevronRight aria-hidden="true" />
                </Button>
              </div>
            </div>
          </>
        )}

        <div className="history-panel__footer">
          <Info aria-hidden="true" />
          <p>
            Journal entries and offline drafts are stored locally in this browser&apos;s IndexedDB.
            Editing or deleting journal text never alters your recorded work hours or attendance
            timestamps.
          </p>
        </div>
      </section>

      <JournalEditorDialog
        open={editorOpen}
        profileId={profile.id}
        timezone={settings.timezone}
        timeFormat={timeFormat}
        editingLog={editingLog}
        onClose={() => setEditorOpen(false)}
        onSaved={(savedLog, mode) => {
          setEditorOpen(false)
          setEditingLog(null)
          setNotice(
            mode === 'created'
              ? `Saved journal entry “${savedLog.title}”.`
              : `Updated journal entry “${savedLog.title}”.`,
          )
        }}
      />

      <DeleteRecordDialog
        open={deletingLog !== null}
        kind="journal"
        recordTitle={deletingLog?.title ?? ''}
        recordMeta={deletingLog ? formatDateKey(deletingLog.activityDate) : undefined}
        onCancel={() => setDeletingLog(null)}
        onConfirm={async () => {
          if (!deletingLog) return
          try {
            await deleteJournalEntry(deletingLog.id)
          } catch {
            throw new Error('Unable to delete the record. Please try again.')
          }
          setDeletingLog(null)
          setNotice('Journal entry deleted successfully.')
        }}
      />
      <JournalOrganizationDialog
        open={orgOpen}
        profileId={profile.id}
        onClose={() => setOrgOpen(false)}
      />
    </div>
  )
}
