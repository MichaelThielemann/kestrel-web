import type { IconName } from './icons'

export interface BulkAction {
  key: string
  label: string
  icon?: IconName
  danger?: boolean
  disabled?: boolean
  loading?: boolean
  shortcut?: { keys: string; label: string }
  test?: string
  run: () => void
}
