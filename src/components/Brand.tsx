import { Link } from 'react-router-dom'

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link className="brand" to="/" aria-label="TimeInamo home">
      <img className="brand__logo" src="/icons/timeinamo-96.png" alt="" />
      {!compact && (
        <span className="brand__text">
          <span className="brand__name">TimeInamo</span>
          <span className="brand__tagline">Track Time. Record Progress.</span>
        </span>
      )}
    </Link>
  )
}
