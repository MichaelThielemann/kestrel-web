import { computed, ref, type Ref } from 'vue'
import type { ListPage, MediaItem } from '#kestrel-admin/types/api'
import { setMediaProvenance } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { MediaViewerSave } from '../utils/media-meta'
import type { DisplayText } from '../utils/display-text'
import { useMediaSettle } from './useMediaSettle'
import type { MediaTextOutcome, MediaTextSaver, MediaWrite } from './useMediaTextSave'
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
  /** `warning` while the last refusal is an expected one, such as a file deleted meanwhile. */
  opErrorTone: Ref<'warning' | null>
  saveFailed: () => string
}

/** State of the media library's file viewer and its save flow (provenance first, then the localized meta); a framing saved from the viewer replaces the shown item and refreshes the library, and an item whose variants are still rendering is read again once they settle. */
export function useMediaViewerState(opts: UseMediaViewerStateOptions) {
  const viewerOpen = ref(false)
  const viewerFile = ref<MediaItem | null>(null)
  const saving = ref(false)
  const viewerBusy = computed(() => saving.value && opts.texts.question.value === null)
  const viewerError = ref<DisplayText>('')
  const viewerErrorTone = ref<'warning' | null>(null)
  const viewerGone = ref(false)
  const { primary } = useContentLocales()

  async function reread(id: string) {
    const { api, capabilities } = opts.deps
    if (viewerFile.value?.id !== id || !capabilities.has('listMedia')) return
    try {
      const page = await api<ListPage<MediaItem>>(capabilities.route('listMedia'), {
        query: { ids: id, locale: primary.value },
      })
      const item = page.items.find((found) => found.id === id)
      if (item && viewerFile.value?.id === id) viewerFile.value = item
    } catch {
      return
    }
  }
  useMediaSettle(
    () => [viewerFile.value],
    (id) => {
      void reread(id)
    },
  )

  function setViewerError(text: DisplayText, tone: 'warning' | null = null) {
    viewerError.value = text
    viewerErrorTone.value = tone
  }

  function openViewer(file: MediaItem) {
    viewerFile.value = file
    setViewerError('')
    viewerGone.value = false
    viewerOpen.value = true
  }

  function closeViewer() {
    viewerOpen.value = false
    viewerFile.value = null
  }

  async function onSaveViewer(save: MediaViewerSave) {
    const f = viewerFile.value
    if (!f || saving.value || viewerGone.value) return
    const { deps, ops, refresh } = opts
    const { provenance, meta } = save
    const named = { name: f.filename, locale: primary.value }
    saving.value = true
    setViewerError('')
    ops.setError?.(null)
    const storeOrigin: MediaWrite | undefined = provenance && {
      input: { provenance },
      send: async (expectedUpdatedAt, reload = refresh) => {
        const result = await runAction(setMediaProvenance, {
          deps,
          id: f.id,
          provenance,
          ...(expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt }),
          ops,
          refresh: reload,
        })
        if (!opts.texts.isLeft()) toastUnexpected(deps, result)
        return result
      },
    }
    let outcome: MediaTextOutcome = { kind: 'saved', item: null, merged: false }
    if (meta)
      outcome = await opts.texts.save({ id: f.id, ...named, ...meta, ...(storeOrigin ? { first: storeOrigin } : {}) })
    else if (storeOrigin) {
      const result = await storeOrigin.send()
      if (!result.ok) outcome = await opts.texts.settle(named, storeOrigin, result)
    }
    saving.value = false
    if (outcome.kind !== 'saved') {
      viewerGone.value = outcome.kind === 'gone'
      setViewerError(opts.opError.value ?? opts.saveFailed(), opts.opError.value ? opts.opErrorTone.value : null)
      return
    }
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

  return {
    viewerOpen,
    viewerFile,
    viewerBusy,
    viewerError,
    viewerErrorTone,
    viewerGone,
    openViewer,
    closeViewer,
    onSaveViewer,
    onFramed,
    onReplaced,
    onGone,
  }
}
