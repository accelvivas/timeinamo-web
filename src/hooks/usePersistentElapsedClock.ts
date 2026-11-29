import { useEffect, useRef, useState } from 'react'
import { flagAttendanceSession } from '../services/attendanceService'
import type { AttendanceSession } from '../types/domain'

const DISCONTINUITY_THRESHOLD_MS = 60_000

export function usePersistentElapsedClock(session: AttendanceSession | undefined) {
  const [now, setNow] = useState(Date.now)
  const baseline = useRef<{ wall: number; monotonic: number } | null>(null)
  const alreadyFlagged = session?.reviewFlags?.includes('wall-clock-discontinuity') ?? false

  useEffect(() => {
    if (!session) return
    let intervalId: number | undefined
    baseline.current = { wall: Date.now(), monotonic: performance.now() }

    const update = () => {
      const wallNow = Date.now()
      const monotonicNow = performance.now()
      const currentBaseline = baseline.current
      if (!currentBaseline) return
      const expectedWall = currentBaseline.wall + (monotonicNow - currentBaseline.monotonic)
      const discontinuity = Math.abs(wallNow - expectedWall)
      setNow(wallNow)

      if (discontinuity > DISCONTINUITY_THRESHOLD_MS && !alreadyFlagged) {
        void flagAttendanceSession(session.id, 'wall-clock-discontinuity')
      }
    }

    const start = () => {
      if (intervalId !== undefined || document.visibilityState !== 'visible') return
      update()
      intervalId = window.setInterval(update, 1000)
    }
    const stop = () => {
      if (intervalId !== undefined) window.clearInterval(intervalId)
      intervalId = undefined
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') start()
      else stop()
    }
    const handleFocus = () => update()

    start()
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleFocus)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleFocus)
    }
  }, [alreadyFlagged, session])

  return now
}
