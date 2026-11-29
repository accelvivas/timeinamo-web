import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

interface EmptyStateShellProps {
  icon: LucideIcon
  title: string
  description: string
  children?: ReactNode
}

export function EmptyStateShell({ icon: Icon, title, description, children }: EmptyStateShellProps) {
  return (
    <section className="empty-state">
      <Icon className="empty-state__icon" aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {children && <div className="empty-state__content">{children}</div>}
    </section>
  )
}
