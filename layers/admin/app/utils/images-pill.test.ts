import { describe, expect, it } from 'vitest'
import { imagesFailedPill, imagesSizesPill, type ImagesPillState } from './images-pill'

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key)
const calm: ImagesPillState = { jobState: null, conflicts: 0, orphaned: 0, pending: 0 }

describe('imagesSizesPill', () => {
  it.each<[string, Partial<ImagesPillState>, string, string]>([
    ['a failed job', { jobState: 'error', conflicts: 2, orphaned: 1, pending: 3 }, 'danger', 'images.pillJobFailed'],
    [
      'a conflicting declaration',
      { conflicts: 2, orphaned: 1, jobState: 'running' },
      'warning',
      'images.pillConflict:{"n":2}',
    ],
    ['orphaned sizes', { orphaned: 1, jobState: 'running' }, 'warning', 'images.pillOrphaned:{"n":1}'],
    ['a running job', { jobState: 'running', pending: 4 }, 'info', 'images.pillSyncing'],
    ['pending variants', { pending: 4 }, 'info', 'images.pillPending:{"n":4}'],
    ['a finished job', { jobState: 'done' }, 'success', 'images.pillCurrent'],
    ['nothing to report', {}, 'success', 'images.pillCurrent'],
  ])('reads %s as %s', (_, patch, variant, text) => {
    expect(imagesSizesPill(t, { ...calm, ...patch })).toEqual({ variant, text })
  })
})

describe('imagesFailedPill', () => {
  it('counts failed variants as danger and none as success', () => {
    expect(imagesFailedPill(t, 3)).toEqual({ variant: 'danger', text: 'images.pillFailed:{"n":3}' })
    expect(imagesFailedPill(t, 0)).toEqual({ variant: 'success', text: 'images.pillNoneFailed' })
  })
})
