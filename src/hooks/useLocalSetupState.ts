import { useEffect, useState } from 'react'
import { useDatabaseStatus } from './useDatabaseStatus'
import { getFreshSetupDefaults, loadLocalSetupState, type LocalSetupSnapshot } from '../services/localSetupState'

type SetupLoadState =
  | { phase: 'loading' }
  | { phase: 'error'; error: unknown }
  | { phase: 'ready'; snapshot: LocalSetupSnapshot }

export function useLocalSetupState() {
  const databaseStatus = useDatabaseStatus()
  const [queryState, setQueryState] = useState<SetupLoadState>({ phase: 'loading' })

  useEffect(() => {
    let active = true

    if (databaseStatus !== 'ready') {
      return () => { active = false }
    }

    loadLocalSetupState()
      .then((snapshot) => active && setQueryState({ phase: 'ready', snapshot }))
      .catch((error: unknown) => active && setQueryState({ phase: 'error', error }))

    return () => { active = false }
  }, [databaseStatus])

  if (databaseStatus === 'initializing') return { phase: 'loading' } as const
  if (databaseStatus === 'error') {
    return { phase: 'error', error: new Error('Local database is unavailable.') } as const
  }
  return queryState
}

export const freshSetupDefaults = getFreshSetupDefaults()
