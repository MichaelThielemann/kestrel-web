import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import type { ActionDeps } from '../actions/types'
import { useMediaViewerState } from './useMediaViewerState'

const outcome = vi.hoisted(() => ({ ok: true }))

vi.mock('#kestrel-core/app/utils/actions', async (importOriginal) => ({ ...(await importOriginal<object>()), runAction: () => Promise.resolve({ ok: outcome.ok }) }))
vi.mock('#kestrel-admin/actions/steps/notify', async (importOriginal) => ({ ...(await importOriginal<object>()), toastUnexpected: () => {} }))
vi.mock('#kestrel-admin/composables/useContentLocales', () => ({ useContentLocales: () => ({ primary: ref('en') }) }))
vi.mock('./useMediaSettle', () => ({ useMediaSettle: () => {} }))

function setup() {
  const success = vi.fn()
  const deps = boundaryCast<ActionDeps>({ t: (key: string) => key, toast: { success, error: vi.fn(), info: vi.fn() } }, 'host')
  const state = useMediaViewerState({
    deps, ops: boundaryCast({}, 'host'), refresh: () => Promise.resolve(), opError: ref(null), saveFailed: () => 'failed',
  })
  state.openViewer(boundaryCast<MediaItem>({ id: 'm1' }, 'json'))
  return { state, success }
}

describe('useMediaViewerState save', () => {
  it('closes the viewer and toasts that the changes were saved', async () => {
    outcome.ok = true
    const { state, success } = setup()

    await state.onSaveViewer({ meta: { locale: 'en', fields: { title: 'Harbour' } } })

    expect(state.viewerOpen.value).toBe(false)
    expect(success).toHaveBeenCalledWith('mediaViewer.saved')
  })

  it('stays open with the error and shows no success toast when the save fails', async () => {
    outcome.ok = false
    const { state, success } = setup()

    await state.onSaveViewer({ meta: { locale: 'en', fields: { title: 'Harbour' } } })

    expect(state.viewerOpen.value).toBe(true)
    expect(state.viewerError.value).toBe('failed')
    expect(success).not.toHaveBeenCalled()
  })
})
