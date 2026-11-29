import { Suspense, type ReactNode } from 'react'

function RouteLoadingState() {
  return (
    <section className="loading-state" role="status" aria-live="polite">
      <span className="loading-state__bar" aria-hidden="true" />
      <span>Loading page...</span>
    </section>
  )
}

export function RouteLoadingBoundary({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteLoadingState />}>{children}</Suspense>
}
