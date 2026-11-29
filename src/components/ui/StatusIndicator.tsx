interface StatusIndicatorProps {
  label: string
  tone?: 'success' | 'danger' | 'neutral'
}

export function StatusIndicator({ label, tone = 'neutral' }: StatusIndicatorProps) {
  return (
    <span className={`status-indicator status-indicator--${tone}`} role="status">
      <span className="status-indicator__dot" aria-hidden="true" />
      {label}
    </span>
  )
}
