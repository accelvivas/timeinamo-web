import { database } from '../database/database'
import type {
  ActivityLog,
  AttendanceSession,
  EntityId,
  ISODate,
  ISODateTime,
  JournalDraft,
} from '../types/domain'
import { parseInstant, toISOString } from '../utils/dateTime'
import { validateJournalInput } from '../utils/journalValidation'

export const DEFAULT_JOURNAL_PAGE_SIZE = 15
export const NEW_JOURNAL_DRAFT_ID = 'new'

export type JournalSortOrder = 'newest' | 'oldest'

export interface JournalFilter {
  profileId: EntityId
  fromDate?: ISODate
  toDate?: ISODate
  keyword?: string
  category?: string
  sortOrder?: JournalSortOrder
  page?: number
  pageSize?: number
}

export interface JournalEntryItem {
  log: ActivityLog
  linkedSession?: AttendanceSession
  hasLocalDraft: boolean
}

export interface JournalPageResult {
  items: JournalEntryItem[]
  totalCount: number
  page: number
  pageSize: number
  totalPages: number
  hasInvalidDateRange: boolean
}

export interface SaveJournalEntryInput {
  profileId: EntityId
  logId?: EntityId
  activityDate: ISODate
  title: string
  description: string
  notes: string
  category?: string
  attendanceSessionId?: EntityId
  expectedUpdatedAt?: ISODateTime
  forceOverwrite?: boolean
  draftId?: string
  clientRequestId?: string
  savedAt?: number | Date
}

export interface SaveJournalDraftInput {
  id: string
  profileId: EntityId
  targetLogId?: EntityId
  activityDate: ISODate
  title: string
  description: string
  notes: string
  category?: string
  attendanceSessionId?: EntityId
  baseUpdatedAt?: ISODateTime
}

export class JournalOperationError extends Error {
  constructor(
    public readonly code: 'validation' | 'invalid-session' | 'not-found',
    message: string,
    public readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message)
    this.name = 'JournalOperationError'
  }
}

export class JournalConflictError extends Error {
  constructor(public readonly latestLog: ActivityLog) {
    super('This journal entry was modified in another tab or window since you opened it.')
    this.name = 'JournalConflictError'
  }
}

const inFlightSaveRequests = new Map<string, Promise<ActivityLog>>()

function compareLogsDesc(left: ActivityLog, right: ActivityLog): number {
  if (right.activityDate !== left.activityDate) {
    return right.activityDate.localeCompare(left.activityDate)
  }
  const rightCreated = parseInstant(right.createdAt) ?? 0
  const leftCreated = parseInstant(left.createdAt) ?? 0
  if (rightCreated !== leftCreated) return rightCreated - leftCreated
  return right.id.localeCompare(left.id)
}

export async function queryJournalEntries(filter: JournalFilter): Promise<JournalPageResult> {
  const pageSize = Math.max(1, Math.min(50, filter.pageSize ?? DEFAULT_JOURNAL_PAGE_SIZE))
  const requestedPage = Math.max(1, filter.page ?? 1)
  const fromDate = filter.fromDate?.trim() || undefined
  const toDate = filter.toDate?.trim() || undefined

  if (fromDate && toDate && fromDate > toDate) {
    return {
      items: [],
      totalCount: 0,
      page: 1,
      pageSize,
      totalPages: 1,
      hasInvalidDateRange: true,
    }
  }

  let candidates: ActivityLog[]
  if (fromDate || toDate) {
    const lower = fromDate ?? '0000-01-01'
    const upper = toDate ?? '9999-12-31'
    candidates = await database.activityLogs
      .where('[profileId+activityDate]')
      .between([filter.profileId, lower], [filter.profileId, upper], true, true)
      .toArray()
  } else {
    candidates = await database.activityLogs
      .where('profileId')
      .equals(filter.profileId)
      .toArray()
  }

  const categoryFilter = filter.category?.trim() ?? ''
  if (categoryFilter === 'uncategorized') {
    candidates = candidates.filter((log) => !log.category)
  } else if (categoryFilter && categoryFilter !== 'all') {
    const targetLower = categoryFilter.toLowerCase()
    candidates = candidates.filter((log) => (log.category ?? '').toLowerCase() === targetLower)
  }

  const keyword = filter.keyword?.trim().toLowerCase() ?? ''
  if (keyword) {
    candidates = candidates.filter(
      (log) =>
        log.title.toLowerCase().includes(keyword) ||
        log.description.toLowerCase().includes(keyword) ||
        log.notes.toLowerCase().includes(keyword) ||
        (log.category ?? '').toLowerCase().includes(keyword),
    )
  }

  candidates.sort(
    filter.sortOrder === 'oldest'
      ? (left, right) => -compareLogsDesc(left, right)
      : compareLogsDesc,
  )

  const totalCount = candidates.length
  if (totalCount === 0) {
    return {
      items: [],
      totalCount: 0,
      page: 1,
      pageSize,
      totalPages: 1,
      hasInvalidDateRange: false,
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const page = Math.min(requestedPage, totalPages)
  const offset = (page - 1) * pageSize
  const pageLogs = candidates.slice(offset, offset + pageSize)

  const linkedIds = Array.from(
    new Set(
      pageLogs
        .map((log) => log.attendanceSessionId)
        .filter((id): id is EntityId => Boolean(id)),
    ),
  )
  const linkedSessions = linkedIds.length
    ? await database.attendanceSessions.where('id').anyOf(linkedIds).toArray()
    : []
  const sessionById = new Map(linkedSessions.map((session) => [session.id, session]))

  const pageLogIds = pageLogs.map((log) => log.id)
  const drafts = pageLogIds.length
    ? await database.journalDrafts.where('id').anyOf(pageLogIds).toArray()
    : []
  const draftIdSet = new Set(drafts.map((draft) => draft.id))

  return {
    items: pageLogs.map((log) => ({
      log,
      linkedSession: log.attendanceSessionId ? sessionById.get(log.attendanceSessionId) : undefined,
      hasLocalDraft: draftIdSet.has(log.id),
    })),
    totalCount,
    page,
    pageSize,
    totalPages,
    hasInvalidDateRange: false,
  }
}

export async function listLinkableSessions(
  profileId: EntityId,
  activityDate: ISODate,
  currentLinkedSessionId?: EntityId,
): Promise<AttendanceSession[]> {
  const sameDay = await database.attendanceSessions
    .where('[profileId+workDate]')
    .equals([profileId, activityDate])
    .toArray()

  const recent = await database.attendanceSessions
    .where('[profileId+timeIn]')
    .between([profileId, ''], [profileId, '\uffff'], true, true)
    .reverse()
    .limit(20)
    .toArray()

  const map = new Map<EntityId, AttendanceSession>()
  for (const session of sameDay) map.set(session.id, session)
  for (const session of recent) {
    if (!map.has(session.id)) map.set(session.id, session)
  }

  if (currentLinkedSessionId && !map.has(currentLinkedSessionId)) {
    const linked = await database.attendanceSessions.get(currentLinkedSessionId)
    if (linked && linked.profileId === profileId) {
      map.set(linked.id, linked)
    }
  }

  return Array.from(map.values()).sort((left, right) => {
    const leftSameDay = left.workDate === activityDate ? 1 : 0
    const rightSameDay = right.workDate === activityDate ? 1 : 0
    if (rightSameDay !== leftSameDay) return rightSameDay - leftSameDay
    return (parseInstant(right.timeIn) ?? 0) - (parseInstant(left.timeIn) ?? 0)
  })
}

async function executeSaveJournalEntry(input: SaveJournalEntryInput): Promise<ActivityLog> {
  const validation = validateJournalInput({
    activityDate: input.activityDate,
    title: input.title,
    description: input.description,
    notes: input.notes,
  })
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] ?? 'Please fix the highlighted fields.'
    throw new JournalOperationError('validation', firstError, validation.errors)
  }

  const nowIso = toISOString(input.savedAt ?? Date.now())
  const linkedSessionId = input.attendanceSessionId?.trim() || undefined
  const category = input.category?.trim() || undefined

  // attendanceSessions is read-only here: editing journal entries never modifies
  // recorded work hours or attendance timestamps.
  return database.transaction(
    'rw',
    database.activityLogs,
    database.attendanceSessions,
    database.journalDrafts,
    async () => {
      if (linkedSessionId) {
        const session = await database.attendanceSessions.get(linkedSessionId)
        if (!session || session.profileId !== input.profileId) {
          throw new JournalOperationError(
            'invalid-session',
            'The selected attendance session no longer exists. Choose another session or unlink it.',
            { attendanceSessionId: 'Selected attendance session could not be found.' },
          )
        }
      }

      if (input.logId) {
        const existing = await database.activityLogs.get(input.logId)
        if (!existing || existing.profileId !== input.profileId) {
          throw new JournalOperationError(
            'not-found',
            'This journal entry was deleted in another tab or window.',
          )
        }

        if (
          input.expectedUpdatedAt &&
          existing.updatedAt !== input.expectedUpdatedAt &&
          !input.forceOverwrite
        ) {
          throw new JournalConflictError(existing)
        }

        const updated: ActivityLog = {
          id: existing.id,
          profileId: existing.profileId,
          activityDate: input.activityDate.trim(),
          // Preserve user-written plain text exactly.
          title: input.title,
          description: input.description,
          notes: input.notes,
          ...(category ? { category } : {}),
          ...(linkedSessionId ? { attendanceSessionId: linkedSessionId } : {}),
          createdAt: existing.createdAt,
          updatedAt: nowIso,
        }

        await database.activityLogs.put(updated)
        await database.journalDrafts.delete(input.draftId ?? existing.id)
        return updated
      }

      const created: ActivityLog = {
        id: crypto.randomUUID(),
        profileId: input.profileId,
        activityDate: input.activityDate.trim(),
        // Preserve user-written plain text exactly.
        title: input.title,
        description: input.description,
        notes: input.notes,
        ...(category ? { category } : {}),
        ...(linkedSessionId ? { attendanceSessionId: linkedSessionId } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      }

      await database.activityLogs.add(created)
      await database.journalDrafts.delete(input.draftId ?? NEW_JOURNAL_DRAFT_ID)
      return created
    },
  )
}

export async function saveJournalEntry(input: SaveJournalEntryInput): Promise<ActivityLog> {
  if (input.clientRequestId) {
    const existingPromise = inFlightSaveRequests.get(input.clientRequestId)
    if (existingPromise) return existingPromise
  }

  const promise = executeSaveJournalEntry(input)
  if (input.clientRequestId) {
    inFlightSaveRequests.set(input.clientRequestId, promise)
    promise.finally(() => {
      inFlightSaveRequests.delete(input.clientRequestId!)
    })
  }
  return promise
}

export async function deleteJournalEntry(logId: EntityId): Promise<boolean> {
  return database.transaction('rw', database.activityLogs, database.journalDrafts, async () => {
    const existing = await database.activityLogs.get(logId)
    await database.journalDrafts.delete(logId)
    if (!existing) return false
    await database.activityLogs.delete(logId)
    return true
  })
}

export async function saveJournalDraft(input: SaveJournalDraftInput): Promise<JournalDraft> {
  const draft: JournalDraft = {
    id: input.id,
    profileId: input.profileId,
    ...(input.targetLogId ? { targetLogId: input.targetLogId } : {}),
    activityDate: input.activityDate,
    title: input.title,
    description: input.description,
    notes: input.notes,
    ...(input.category ? { category: input.category } : {}),
    ...(input.attendanceSessionId ? { attendanceSessionId: input.attendanceSessionId } : {}),
    ...(input.baseUpdatedAt ? { baseUpdatedAt: input.baseUpdatedAt } : {}),
    savedAt: new Date().toISOString(),
  }
  await database.journalDrafts.put(draft)
  return draft
}

export async function getJournalDraft(draftId: string): Promise<JournalDraft | undefined> {
  return database.journalDrafts.get(draftId)
}

export async function deleteJournalDraft(draftId: string): Promise<void> {
  await database.journalDrafts.delete(draftId)
}
