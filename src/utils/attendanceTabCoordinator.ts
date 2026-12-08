const ATTENDANCE_LOCK_NAME = 'timeinamo:attendance-write'
const ATTENDANCE_CHANNEL_NAME = 'timeinamo:attendance-sync'

function notifyOtherTabs(eventType: string) {
  if (typeof BroadcastChannel === 'undefined') return
  try {
    const channel = new BroadcastChannel(ATTENDANCE_CHANNEL_NAME)
    channel.postMessage({ type: eventType, timestamp: Date.now() })
    channel.close()
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts.
  }
}

/**
 * Coordinates attendance mutations across open browser tabs using the Web Locks
 * API when supported, backed by Dexie IndexedDB transactions as the source of truth.
 */
export async function withAttendanceWriteLock<T>(
  eventType: string,
  operation: () => Promise<T>,
): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request(ATTENDANCE_LOCK_NAME, async () => {
      const result = await operation()
      notifyOtherTabs(eventType)
      return result
    })
  }
  const result = await operation()
  notifyOtherTabs(eventType)
  return result
}
