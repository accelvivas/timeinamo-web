import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { useDatabaseStatus } from './useDatabaseStatus'
import {
  getFreshSetupDefaults,
  loadLocalSetupState,
  type LocalSetupSnapshot,
} from '../services/localSetupState'

type SetupLoadState =
  | { phase: 'loading' }
  | { phase: 'error'; error: unknown }
  | { phase: 'ready'; snapshot: LocalSetupSnapshot }

export function useLocalSetupState() {
  const databaseStatus = useDatabaseStatus()
  const [queryState, setQueryState] = useState<SetupLoadState>({ phase: 'loading' })

  useEffect(() => {
    if (databaseStatus !== 'ready') return

    const subscription = liveQuery(loadLocalSetupState).subscribe({
      next: (snapshot) => setQueryState({ phase: 'ready', snapshot }),
      error: (error: unknown) => setQueryState({ phase: 'error', error }),
    })

    return () => subscription.unsubscribe()
  }, [databaseStatus])

  if (databaseStatus === 'initializing') return { phase: 'loading' } as const
  if (databaseStatus === 'error') {
    return { phase: 'error', error: new Error('Local database is unavailable.') } as const
  }
  return queryState
}

export const freshSetupDefaults = getFreshSetupDefaults()
