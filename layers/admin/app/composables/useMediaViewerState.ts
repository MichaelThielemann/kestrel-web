import { computed, ref, type Ref } from 'vue'
import type { ListPage, MediaItem } from '#kestrel-admin/types/api'
import { setMediaProvenance } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { MediaViewerSave } from '../utils/media-meta'
import type { DisplayText } from '../utils/display-text'
import { useMediaSettle } from './useMediaSettle'
import type { MediaTextOutcome, MediaTextSaver } from './useMediaTextSave'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'

export interface UseMediaViewerStateOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  /** Stores the texts and asks when somebody else changed one of them too. */
  texts: MediaTextSaver
  /** The last inline error the ops port reported, shown when a save fails. */
  opError: Ref<DisplayText | null>
  saveFailed: () => string
}

/** State of the media library's file viewer and its save flow (provenance first, then the localized meta); a framing saved from the viewer replaces the shown item and refreshes the library, and an item whose variants are still rendering is read again once they settle. */
export function useMediaViewerState(opts: UseMediaViewerStateOptions) {
  const viewerOpen = ref(false)
  const viewerFile = ref<MediaItem | null>(null)
  const saving = ref(false)
  const viewerBusy = computed(() => saving.value && opts.texts.question.value === null)
  const viewerError = ref<DisplayText>('')
  const { primary } = useContentLocales()

  async function reread(id: string) {
    const { api, capabilities } = opts.deps
    if (viewerFile.value?.id !== id || !capabilities.has('listMedia')) return
    try {
      const page = await api<ListPage<MediaItem>>(capabilities.route('listMedia'), { query: { ids: id, locale: primary.value } })
      const item = page.items.find((found) => found.id === id)
      if (item && viewerFile.value?.id === id) viewerFile.value = item
    } catch {
      return
    }
  }
  useMediaSettle(() => [viewerFile.value], (id) => { void reread(id) })

  function openViewer(file: MediaItem) {
    viewerFile.value = file
    viewerError.value = ''
    viewerOpen.value = true
  }

  function closeViewer() {
    viewerOpen.value = false
    viewerFile.value = null
  }

  async function onSaveViewer(save: MediaViewerSave) {
    const f = viewerFile.value
    if (!f || saving.value) return
    const { deps, ops, refresh } = opts
    const { provenance, meta } = save
    saving.value = true
    viewerError.value = ''
    const storeOrigin = provenance && (async (expectedUpdatedAt?: number) => {
      const result = await runAction(setMediaProvenance, { deps, id: f.id, provenance, ...(expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt }), ops, refresh })
      toastUnexpected(deps, result)
      return result
    })
    let outcome: MediaTextOutcome = { kind: 'saved', item: null, merged: false }
    if (meta) outcome = await opts.texts.save({ id: f.id, ...meta, ...(storeOrigin ? { first: storeOrigin } : {}) })
    else if (storeOrigin) {
      if (!(await storeOrigin()).ok) outcome = { kind: 'failed' }
    }
    saving.value = false
    if (outcome.kind === 'failed') viewerError.value = opts.opError.value ?? opts.saveFailed()
    if (outcome.kind !== 'saved') return
    viewerOpen.value = false
    if (provenance || meta) deps.toast.success(deps.t(outcome.merged ? 'toast.savedMerged' : 'mediaViewer.saved'))
  }

  async function onFramed(item: MediaItem) {
    if (viewerFile.value?.id === item.id) viewerFile.value = item
    await opts.refresh()
  }

  async function onReplaced(item: MediaItem) {
    await opts.refresh()
    await reread(item.id)
  }

  async function onGone() {
    await opts.refresh()
  }

  return { viewerOpen, viewerFile, viewerBusy, viewerError, openViewer, closeViewer, onSaveViewer, onFramed, onReplaced, onGone }
}
