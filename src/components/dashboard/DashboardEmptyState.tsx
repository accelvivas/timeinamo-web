import { Clock3 } from 'lucide-react'
import { Link } from 'react-router-dom'

export function DashboardEmptyState() {
  return (
    <div className="dashboard-empty">
      <Clock3 aria-hidden="true" />
      <div><h3>No recorded activity yet</h3><p>Your completed attendance sessions will appear here.</p></div>
      <Link className="button button--secondary" to="/attendance">Record your first session</Link>
    </div>
  )
}
