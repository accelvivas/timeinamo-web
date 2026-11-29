import { useContext } from 'react'
import { DatabaseErrorContext } from '../app/databaseContext'

export function useDatabaseError() {
  return useContext(DatabaseErrorContext)
}
