import { database } from '../database/database'
import type { BreakEvent, BreakReviewFlag, BreakType, EntityId } from '../types/domain'
import { withAttendanceWriteLock } from '../utils/attendanceTabCoordinator'
import { parseInstant, toISOString } from '../utils/dateTime'

export class BreakOperationError extends Error {
  constructor(public readonly code: 'no-active-session' | 'configured-deduction') {
    super(
      code === 'no-active-session'
        ? 'Breaks can only be recorded inside an active attendance session.'
        : 'This session uses its configured unpaid deduction instead of tracked breaks.',
    )
  }
}

function appendFlag(flags: BreakReviewFlag[] | undefined, flag: BreakReviewFlag) {
  return flags?.includes(flag) ? flags : [...(flags ?? []), flag]
}

async function findOpenBreak(attendanceSessionId: EntityId) {
  return database.breakEvents
    .where('[attendanceSessionId+status]')
    .equals([attendanceSessionId, 'open'])
    .first()
}

export async function getOpenBreak(attendanceSessionId: EntityId) {
  return findOpenBreak(attendanceSessionId)
}

export async function startBreak(
  attendanceSessionId: EntityId,
  capturedAt: number | Date = Date.now(),
  breakType: BreakType = 'unpaid',
) {
  const startTime = toISOString(capturedAt)
  return withAttendanceWriteLock('break-start', () =>
    database.transaction('rw', database.attendanceSessions, database.breakEvents, async () => {
      const session = await database.attendanceSessions.get(attendanceSessionId)
      if (!session || session.status !== 'in-progress') throw new BreakOperationError('no-active-session')
      if ((session.breakDeductionMode ?? 'tracked') !== 'tracked') {
        throw new BreakOperationError('configured-deduction')
      }
      const existing = await findOpenBreak(attendanceSessionId)
      if (existing) return { breakEvent: existing, created: false } as const

      const breakEvent: BreakEvent = {
        id: crypto.randomUUID(),
        attendanceSessionId,
        startTime,
        status: 'open',
        breakType,
        reviewFlags: [],
      }
      await database.breakEvents.add(breakEvent)
      return { breakEvent, created: true } as const
    }),
  )
}

export async function endBreak(attendanceSessionId: EntityId, capturedAt: number | Date = Date.now()) {
  const endTime = toISOString(capturedAt)
  const endMilliseconds = parseInstant(endTime)!
  return withAttendanceWriteLock('break-end', () =>
    database.transaction('rw', database.attendanceSessions, database.breakEvents, async () => {
      const session = await database.attendanceSessions.get(attendanceSessionId)
      if (!session || session.status !== 'in-progress') throw new BreakOperationError('no-active-session')
      const openBreak = await findOpenBreak(attendanceSessionId)
      if (!openBreak) return { breakEvent: null, ended: false } as const

      const startMilliseconds = parseInstant(openBreak.startTime)
      let reviewFlags = openBreak.reviewFlags
      if (startMilliseconds === null || endMilliseconds < startMilliseconds) {
        reviewFlags = appendFlag(reviewFlags, 'end-before-start')
      }
      const closed: BreakEvent = { ...openBreak, endTime, status: 'closed', reviewFlags }
      await database.breakEvents.put(closed)
      return { breakEvent: closed, ended: true } as const
    }),
  )
}

export async function resolveIncompleteBreaksAtTimeOut(attendanceSessionId: EntityId) {
  return database.transaction('rw', database.attendanceSessions, database.breakEvents, async () => {
    const session = await database.attendanceSessions.get(attendanceSessionId)
    if (!session?.timeOut) return 0
    const events = await database.breakEvents.where('attendanceSessionId').equals(attendanceSessionId).toArray()
    const incomplete = events.filter((event) => event.status === 'closed' && !event.endTime)
    for (const event of incomplete) {
      const start = parseInstant(event.startTime)
      const end = parseInstant(session.timeOut)
      let reviewFlags: BreakReviewFlag[] | undefined = event.reviewFlags?.filter((flag) => flag !== 'missing-end-time')
      if (start === null || end === null || end < start) reviewFlags = appendFlag(reviewFlags, 'end-before-start')
      await database.breakEvents.put({
        ...event,
        endTime: session.timeOut,
        reviewFlags,
        resolvedAt: new Date().toISOString(),
      })
    }
    return incomplete.length
  })
}

export async function markSessionReviewed(attendanceSessionId: EntityId) {
  return database.attendanceSessions.update(attendanceSessionId, { reviewedAt: new Date().toISOString() })
}
