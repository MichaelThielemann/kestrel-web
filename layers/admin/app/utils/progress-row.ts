import type { IconName } from './icons'

/** Tone of a `KestrelUiProgressRow` and of its status. */
export type ProgressRowTone = 'default' | 'muted' | 'success' | 'warning' | 'danger'

/** The status a `KestrelUiProgressRow` shows as icon and text. */
export interface ProgressRowStatus {
  text: string
  icon?: IconName
  tone?: ProgressRowTone
  /** Shows the bird mark with beating wings in place of the icon. */
  busy?: boolean
}

/** `status` of a row a run failed on, where the run got `through` others: it sets the row apart from those, and where nothing went through the dialog says so above the rows. */
export const failedRowStatus = (through: number, status: ProgressRowStatus): ProgressRowStatus | undefined => (through > 0 ? status : undefined)

/** Fill colour of a `KestrelUiProgress` bar. */
export type ProgressTone = 'default' | 'success' | 'warning' | 'danger' | 'muted'

/** The thin bar of a `KestrelUiProgressRow`. */
export interface ProgressRowProgress {
  /** Percent, 0–100; leave it out for an indeterminate bar. */
  value?: number
  label: string
  valueText?: string
  tone?: ProgressTone
}
