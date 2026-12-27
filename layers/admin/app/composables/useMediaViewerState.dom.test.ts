import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import type { ActionDeps, BusyPort } from '../actions/types'
import { metaOf } from '../utils/media-meta'
import { useMediaTextSave } from './useMediaTextSave'
import { useMediaViewerState } from './useMediaViewerState'

const outcome = vi.hoisted(() => ({ ok: true }))

vi.mock('#kestrel-core/app/utils/actions', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runAction: () => Promise.resolve({ ok: outcome.ok }),
}))
vi.mock('#kestrel-admin/actions/steps/notify', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toastUnexpected: () => {},
}))
vi.mock('#kestrel-admin/composables/useContentLocales', () => ({ useContentLocales: () => ({ primary: ref('en') }) }))
vi.mock('./useMediaSettle', () => ({ useMediaSettle: () => {} }))

function setup() {
  const success = vi.fn()
  const deps = boundaryCast<ActionDeps>(
    { t: (key: string) => key, toast: { success, error: vi.fn(), info: vi.fn() } },
    'host',
  )
  const ops = boundaryCast<BusyPort>({}, 'host')
  const refresh = () => Promise.resolve()
  const state = useMediaViewerState({
    deps,
    ops,
    refresh,
    texts: useMediaTextSave({ deps, ops, refresh }),
    opError: ref(null),
    opErrorTone: ref(null),
    saveFailed: () => 'failed',
  })
  state.openViewer(boundaryCast<MediaItem>({ id: 'm1' }, 'json'))
  return { state, success }
}

const base = metaOf({ alt: null, title: null, description: null, updatedAt: 1 })

describe('useMediaViewerState save', () => {
  it('closes the viewer and toasts that the changes were saved', async () => {
    outcome.ok = true
    const { state, success } = setup()

    await state.onSaveViewer({ meta: { locale: 'en', fields: { title: 'Harbour' }, base } })

    expect(state.viewerOpen.value).toBe(false)
    expect(success).toHaveBeenCalledWith('mediaViewer.saved')
  })

  it('stays open with the error and shows no success toast when the save fails', async () => {
    outcome.ok = false
    const { state, success } = setup()

    await state.onSaveViewer({ meta: { locale: 'en', fields: { title: 'Harbour' }, base } })

    expect(state.viewerOpen.value).toBe(true)
    expect(state.viewerError.value).toBe('failed')
    expect(success).not.toHaveBeenCalled()
  })
})
