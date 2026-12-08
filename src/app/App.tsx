import { RouterProvider } from 'react-router-dom'
import { AppLockGate } from '../components/AppLockGate'
import { DatabaseProvider } from './DatabaseProvider'
import { router } from './router'

export function App() {
  return (
    <DatabaseProvider>
      <AppLockGate>
        <RouterProvider router={router} />
      </AppLockGate>
    </DatabaseProvider>
  )
}
