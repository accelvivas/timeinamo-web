import Dexie from 'dexie'
import { database } from '../database/database'
import type {
  AttendanceCorrection,
  AttendanceCorrectionValues,
  AttendanceSession,
  EntityId,
} from '../types/domain'
import { withAttendanceWriteLock } from '../utils/attendanceTabCoordinator'
import {
  validateManualAttendanceInput,
  type ManualAttendanceDraftInput,
} from '../utils/manualAttendance'
import { selectSessionDurations } from '../utils/sessionDuration'
import { checkAttendanceIntervalConflict } from './attendanceValidationService'

export class ManualAttendanceError extends Error {
  constructor(
    public readonly code:
      | 'validation'
      | 'overlap'
      | 'not-found'
      | 'not-manual'
      | 'storage',
    message: string,
    public readonly details: {
      errors?: string[]
      conflictingSession?: AttendanceSession
    } = {},
  ) {
    super(message)
    this.name = 'ManualAttendanceError'
  }
}

export interface SaveManualAttendanceInput {
  profileId: EntityId
  editingSessionId?: EntityId
  draft: ManualAttendanceDraftInput
  actorLabel: string
  editReason?: string
  updateInternshipStartDate?: boolean
  clientRequestId?: string
  timeFormat?: '12-hour' | '24-hour'
}

export interface SaveManualAttendanceResult {
  session: AttendanceSession
  deduplicated: boolean
  updatedStartDate: boolean
}

function classifyStorageError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'This browser does not have enough storage available to save this attendance record.'
  }
  if (error instanceof Dexie.DatabaseClosedError || error instanceof Dexie.OpenFailedError) {
    return 'Local browser storage is unavailable. Check private-browsing or site-storage settings.'
  }
  return 'The attendance record could not be saved. No data was modified.'
}

export async function saveManualAttendance({
  profileId,
  editingSessionId,
  draft,
  actorLabel,
  editReason,
  updateInternshipStartDate = false,
  clientRequestId,
  timeFormat,
}: SaveManualAttendanceInput): Promise<SaveManualAttendanceResult> {
  const now = draft.now ?? Date.now()
  const validated = validateManualAttendanceInput({ ...draft, now })
  if (!validated.valid) {
    throw new ManualAttendanceError(
      'validation',
      validated.errors[0] ?? 'Please fix the highlighted fields.',
      { errors: validated.errors },
    )
  }

  if (editingSessionId && (!editReason || editReason.trim().length < 3)) {
    throw new ManualAttendanceError(
      'validation',
      'Enter a short reason (at least 3 characters) when updating a manual record.',
      { errors: ['Enter a short reason (at least 3 characters) when updating a manual record.'] },
    )
  }

  try {
    return await withAttendanceWriteLock('manual-attendance', () =>
      database.transaction(
        'rw',
        database.attendanceSessions,
        database.attendanceCorrections,
        database.workSettings,
        async () => {
        if (clientRequestId && !editingSessionId) {
          const existingDuplicate = await database.attendanceSessions
            .where('clientRequestId')
            .equals(clientRequestId)
            .first()
          if (existingDuplicate) {
            return {
              session: existingDuplicate,
              deduplicated: true,
              updatedStartDate: false,
            }
          }
        }

        if (editingSessionId && clientRequestId) {
          const existingCorrection = await database.attendanceCorrections
            .where('clientRequestId')
            .equals(clientRequestId)
            .first()
          if (existingCorrection) {
            const existingSession = await database.attendanceSessions.get(editingSessionId)
            if (existingSession) {
              return {
                session: existingSession,
                deduplicated: true,
                updatedStartDate: false,
              }
            }
          }
        }

        const conflict = await checkAttendanceIntervalConflict({
          profileId,
          startMs: validated.timeInMs,
          endMs: validated.timeOutMs,
          timezone: draft.timezone,
          excludeSessionId: editingSessionId,
          now,
          timeFormat,
        })

        if (conflict.hasConflict) {
          throw new ManualAttendanceError(
            'overlap',
            conflict.message ?? 'This entry overlaps an existing attendance session.',
            { conflictingSession: conflict.conflictingSession },
          )
        }

        const nowIso = new Date(now).toISOString()
        let savedSession: AttendanceSession

        if (editingSessionId) {
          const existing = await database.attendanceSessions.get(editingSessionId)
          if (!existing || existing.profileId !== profileId) {
            throw new ManualAttendanceError(
              'not-found',
              'The attendance record could not be found.',
            )
          }
          if ((existing.entryMethod ?? existing.source) !== 'manual') {
            throw new ManualAttendanceError(
              'not-manual',
              'Real-time timer records cannot be overwritten here. Use the session correction flow instead.',
            )
          }

          const previousDurations = selectSessionDurations(existing, [], now)
          const previousValues: AttendanceCorrectionValues = {
            workDate: existing.workDate,
            timeIn: existing.timeIn,
            ...(existing.timeOut ? { timeOut: existing.timeOut } : {}),
            breakMinutes: existing.breakMinutes,
            status: existing.status,
            breakDeductionMode: existing.breakDeductionMode ?? 'configured',
            grossMilliseconds: previousDurations.grossMilliseconds,
            unpaidBreakMilliseconds: previousDurations.unpaidBreakMilliseconds,
            creditedMilliseconds: previousDurations.creditedMilliseconds,
          }

          savedSession = {
            ...existing,
            workDate: validated.workDate,
            timeIn: validated.timeInIso,
            timeOut: validated.timeOutIso,
            breakMinutes: validated.breakMinutes,
            creditedMinutes: validated.creditedMinutes,
            status: 'completed',
            source: 'manual',
            entryMethod: 'manual',
            isAdjusted: true,
            breakDeductionMode: 'configured',
            workDescription: validated.workDescription,
            notes: validated.notes,
            createdAt: existing.createdAt ?? nowIso,
            updatedAt: nowIso,
          }

          const updatedValues: AttendanceCorrectionValues = {
            workDate: savedSession.workDate,
            timeIn: savedSession.timeIn,
            timeOut: savedSession.timeOut,
            breakMinutes: savedSession.breakMinutes,
            status: savedSession.status,
            breakDeductionMode: 'configured',
            grossMilliseconds: validated.durations.grossMilliseconds,
            unpaidBreakMilliseconds: validated.durations.unpaidBreakMilliseconds,
            creditedMilliseconds: validated.durations.creditedMilliseconds,
          }

          const correction: AttendanceCorrection = {
            id: crypto.randomUUID(),
            attendanceSessionId: existing.id,
            previousValues,
            updatedValues,
            reason: editReason!.trim(),
            correctedAt: nowIso,
            actorLabel: actorLabel.trim() || 'Local device user',
            correctionSource: 'manual-edit',
            action: 'edit',
            ...(clientRequestId ? { clientRequestId } : {}),
          }

          await database.attendanceSessions.put(savedSession)
          await database.attendanceCorrections.add(correction)
        } else {
          savedSession = {
            id: crypto.randomUUID(),
            profileId,
            workDate: validated.workDate,
            timeIn: validated.timeInIso,
            timeOut: validated.timeOutIso,
            breakMinutes: validated.breakMinutes,
            creditedMinutes: validated.creditedMinutes,
            status: 'completed',
            source: 'manual',
            entryMethod: 'manual',
            isAdjusted: false,
            reviewFlags: [],
            breakDeductionMode: 'configured',
            ...(validated.workDescription ? { workDescription: validated.workDescription } : {}),
            ...(validated.notes ? { notes: validated.notes } : {}),
            createdAt: nowIso,
            updatedAt: nowIso,
            ...(clientRequestId ? { clientRequestId } : {}),
          }
          await database.attendanceSessions.add(savedSession)
        }

        let updatedStartDate = false
        if (updateInternshipStartDate) {
          const settings = await database.workSettings
            .where('profileId')
            .equals(profileId)
            .first()
          if (
            settings &&
            (!settings.internshipStartDate || validated.workDate < settings.internshipStartDate)
          ) {
            await database.workSettings.update(settings.id, {
              internshipStartDate: validated.workDate,
            })
            updatedStartDate = true
          }
        }

        return {
          session: savedSession,
          deduplicated: false,
          updatedStartDate,
        }
      },
      ),
    )
  } catch (error) {
    if (error instanceof ManualAttendanceError) throw error
    throw new ManualAttendanceError('storage', classifyStorageError(error))
  }
}

export async function deleteManualAttendance(
  sessionId: EntityId,
  profileId: EntityId,
  actorLabel = 'Local device user',
): Promise<boolean> {
  try {
    return await withAttendanceWriteLock('manual-attendance-delete', () =>
      database.transaction(
        'rw',
        database.attendanceSessions,
        database.attendanceCorrections,
        database.breakEvents,
        async () => {
          const existing = await database.attendanceSessions.get(sessionId)
          if (!existing || existing.profileId !== profileId) {
            return false
          }
          if ((existing.entryMethod ?? existing.source) !== 'manual') {
            throw new ManualAttendanceError(
              'not-manual',
              'Only manually entered historical records can be deleted here.',
            )
          }

          const nowIso = new Date().toISOString()
          const previousDurations = selectSessionDurations(existing, [])
          const tombstone: AttendanceCorrection = {
            id: crypto.randomUUID(),
            attendanceSessionId: existing.id,
            previousValues: {
              workDate: existing.workDate,
              timeIn: existing.timeIn,
              ...(existing.timeOut ? { timeOut: existing.timeOut } : {}),
              breakMinutes: existing.breakMinutes,
              status: existing.status,
              breakDeductionMode: existing.breakDeductionMode ?? 'configured',
              grossMilliseconds: previousDurations.grossMilliseconds,
              unpaidBreakMilliseconds: previousDurations.unpaidBreakMilliseconds,
              creditedMilliseconds: previousDurations.creditedMilliseconds,
            },
            updatedValues: {},
            reason: 'Deleted manually entered historical attendance record.',
            correctedAt: nowIso,
            actorLabel: actorLabel.trim() || 'Local device user',
            correctionSource: 'deletion-tombstone',
            action: 'delete',
          }

          // Preserve existing audit history and record a deletion tombstone.
          await database.attendanceCorrections.add(tombstone)
          await database.breakEvents.where('attendanceSessionId').equals(sessionId).delete()
          await database.attendanceSessions.delete(sessionId)
          return true
        },
      ),
    )
  } catch (error) {
    if (error instanceof ManualAttendanceError) throw error
    throw new ManualAttendanceError('storage', classifyStorageError(error))
  }
}
