import { RouterProvider } from 'react-router-dom'
import { AppLockGate } from '../components/AppLockGate'
import { DatabaseProvider } from './DatabaseProvider'
import { router } from './router'
import { ThemeProvider } from './ThemeProvider'

export function App() {
  return (
    <DatabaseProvider>
      <ThemeProvider>
        <AppLockGate>
          <RouterProvider router={router} />
        </AppLockGate>
      </ThemeProvider>
    </DatabaseProvider>
  )
}
