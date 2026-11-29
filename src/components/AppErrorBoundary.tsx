import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from './ui/Button'

interface Props { children: ReactNode }
interface State { hasError: boolean }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('TimeInamo page error', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="boundary-state" role="alert">
          <AlertTriangle aria-hidden="true" />
          <h1>This page could not be displayed</h1>
          <p>Your locally stored records have not been changed.</p>
          <Button variant="secondary" onClick={() => window.location.reload()}>Reload page</Button>
        </section>
      )
    }

    return this.props.children
  }
}
