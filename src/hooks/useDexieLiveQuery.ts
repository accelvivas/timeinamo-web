import { liveQuery } from 'dexie'
import { useEffect, useState, type DependencyList } from 'react'

type LiveQueryState<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'error'; error: unknown }

export function useDexieLiveQuery<T>(query: () => T | Promise<T>, dependencies: DependencyList) {
  const [state, setState] = useState<LiveQueryState<T>>({ status: 'loading' })

  useEffect(() => {
    const subscription = liveQuery(query).subscribe({
      next: (value) => setState({ status: 'ready', value }),
      error: (error: unknown) => setState({ status: 'error', error }),
    })
    return () => subscription.unsubscribe()
    // The caller controls when the query closure must be replaced.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies)

  return state
}
