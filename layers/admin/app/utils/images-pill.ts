import type { StatusPill } from './stale-messages'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** What the variants panel's pill is derived from. */
export interface ImagesPillState {
  jobState: 'running' | 'paused' | 'done' | 'error' | null
  conflicts: number
  orphaned: number
  pending: number
}

/** The one-word state of the image variants: a failed sync first, then declarations that differ or variants nothing declares, then work in progress, then in sync. */
export function imagesSizesPill(t: Translate, state: ImagesPillState): StatusPill {
  if (state.jobState === 'error') return { variant: 'danger', text: t('images.pillJobFailed') }
  if (state.conflicts > 0) return { variant: 'warning', text: t('images.pillConflict', { n: state.conflicts }) }
  if (state.orphaned > 0) return { variant: 'warning', text: t('images.pillOrphaned', { n: state.orphaned }) }
  if (state.jobState === 'running') return { variant: 'info', text: t('images.pillSyncing') }
  if (state.pending > 0) return { variant: 'info', text: t('images.pillPending', { n: state.pending }) }
  return { variant: 'success', text: t('images.pillCurrent') }
}

/** The pill of the failed-variants panel. */
export function imagesFailedPill(t: Translate, failed: number): StatusPill {
  return failed > 0
    ? { variant: 'danger', text: t('images.pillFailed', { n: failed }) }
    : { variant: 'success', text: t('images.pillNoneFailed') }
}
