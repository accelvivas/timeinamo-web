import { Coffee } from 'lucide-react'
import { usePersistentElapsedClock } from '../../hooks/usePersistentElapsedClock'
import type { AttendanceSession, BreakEvent } from '../../types/domain'
import { formatElapsedDuration } from '../../utils/attendanceDuration'
import { selectSessionDurations } from '../../utils/sessionDuration'

export function LiveSessionClock({ session, breakEvents }: { session: AttendanceSession; breakEvents: BreakEvent[] }) {
  const now = usePersistentElapsedClock(session)
  const duration = selectSessionDurations(session, breakEvents, now)
  const onBreak = breakEvents.some((event) => event.status === 'open')

  return (
    <div className="dashboard-live-clock" aria-label={`Current credited time ${formatElapsedDuration(duration.creditedMilliseconds)}`}>
      <span>{formatElapsedDuration(duration.creditedMilliseconds)}</span>
      <small>{onBreak ? <><Coffee aria-hidden="true" /> Break in progress</> : 'Current credited time'}</small>
    </div>
  )
}
