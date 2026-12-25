import type { IconName } from './icons'

export interface BulkAction {
  key: string
  label: string
  /** Shown instead of `label` where the bar is too narrow for it, with `name`, which contains it, as the button's name. */
  short?: { label: string; name: string }
  icon?: IconName
  danger?: boolean
  /** Drawn beside the count instead of among the actions, for one that changes what is selected. */
  beside?: boolean
  disabled?: boolean
  loading?: boolean
  /** Shown next to the spinner instead of the label, at every width, while the action runs. */
  progress?: string
  shortcut?: { keys: string; label: string }
  test?: string
  run: () => void
}
