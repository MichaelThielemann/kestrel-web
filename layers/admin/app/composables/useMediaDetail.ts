import { computed, getCurrentScope, onMounted, onScopeDispose, onUnmounted, ref, shallowRef, watch, type Ref } from 'vue'
import { beforeAccountLeave, isLeavingForAccount } from '../utils/account-state'
import { onBeforeRouteLeave } from 'vue-router'
import type { MediaItem } from '#kestrel-admin/types/api'
import { renameOrMove, setMediaMeta } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { DisplayText } from '../utils/display-text'
import { draftChanged, draftOf, draftSave, emptyDraft, type MediaDetailDraft } from '../utils/media-detail'
import type { MediaSelection } from './useMediaSelection'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { originsForSave, storedOriginsOf } from '../utils/text-origin'

export interface UseMediaDetailOptions {
  /** Only the library page shows the column; elsewhere nothing is selected for it and no leave guard is set. */
  enabled: boolean
  selection: Pick<MediaSelection, 'selectedItems'>
  files: Ref<MediaItem[]>
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  /** The last inline error the ops port reported, shown when a save fails. */
  opError: Ref<DisplayText | null>
  /** `warning` while the last refusal is an expected one, such as a name that is taken. */
  opErrorTone: Ref<'warning' | null>
  saveFailed: () => string
  leaveMessage: () => string
}

/** The file the detail column shows, the draft of its name and alt text, and the save flow. While the draft holds unsaved input the column stays on that file when the selection moves; the draft lives here so it outlasts the column switching between side panel and dialog. A save renames first, then writes the alt text of the default language. */
export function useMediaDetail(opts: UseMediaDetailOptions) {
  const { primary } = useContentLocales()
  const { schema } = useSchema()
  const base = ref<MediaDetailDraft>(emptyDraft())
  const draft = ref<MediaDetailDraft>(emptyDraft())
  const pinned = shallowRef<MediaItem | null>(null)
  const saving = ref(false)
  const error = ref<DisplayText>('')
  const errorTone = ref<'warning' | null>(null)
  let removed: { file: MediaItem, draft: MediaDetailDraft } | null = null

  const dirty = computed(() => draftChanged(base.value, draft.value))
  const selected = computed<MediaItem | null>(() => {
    if (!opts.enabled) return null
    const items = opts.selection.selectedItems.value
    const only = items.length === 1 ? items[0] : undefined
    return only?.type === 'file' ? only.file : null
  })
  const file = computed<MediaItem | null>(() => {
    const keep = pinned.value
    if (!keep) return selected.value
    return opts.files.value.find((f) => f.id === keep.id) ?? keep
  })
  const diverged = computed(() => dirty.value && file.value !== null && selected.value?.id !== file.value.id)

  let resetting = false
  let restoring = false
  function syncPin() {
    if (restoring) return
    pinned.value = dirty.value ? (pinned.value ?? file.value) : null
  }
  watch(dirty, () => { if (!resetting) syncPin() }, { flush: 'sync' })

  let lastId: string | null = null
  watch(() => [file.value?.id ?? null, file.value?.filename, file.value?.alt] as const, ([id]) => {
    const current = file.value
    const next = current ? draftOf(current) : emptyDraft()
    const untouched = !draftChanged(base.value, draft.value)
    const sameFile = id === lastId
    lastId = id
    resetting = true
    base.value = next
    if (!sameFile || untouched || !draftChanged(next, draft.value)) draft.value = { ...next }
    resetting = false
    syncPin()
  }, { immediate: true, flush: 'sync' })

  function clearError() {
    if (!error.value) return
    error.value = ''
    errorTone.value = null
    opts.ops.setError?.(null)
  }
  watch(draft, clearError, { deep: true })

  function discard() {
    draft.value = { ...base.value }
  }

  async function save() {
    const target = file.value
    if (!target || saving.value || !dirty.value) return
    const changes = draftSave(base.value, draft.value)
    const { deps, ops, refresh } = opts
    saving.value = true
    error.value = ''
    errorTone.value = null
    ops.setError?.(null)
    let ok = true
    if (changes.filename !== undefined) {
      const result = await runAction(renameOrMove, { deps, target: { kind: 'file-rename', id: target.id, filename: changes.filename }, notify: 'inline', ops, refresh })
      toastUnexpected(deps, result)
      ok = result.ok
    }
    if (ok && changes.alt !== undefined) {
      const origins = schema.value?.mediaTextOrigin === true ? originsForSave({ alt: changes.alt }, {}, { alt: storedOriginsOf(target).alt }) : {}
      const result = await runAction(setMediaMeta, { deps, id: target.id, locale: primary.value, fields: { alt: changes.alt }, origins, ops, refresh })
      toastUnexpected(deps, result)
      ok = result.ok
    }
    saving.value = false
    if (!ok) {
      error.value = opts.opError.value ?? opts.saveFailed()
      errorTone.value = opts.opError.value ? opts.opErrorTone.value : null
    }
  }

  function forget(ids: readonly string[]) {
    const keep = pinned.value
    if (!keep || !ids.includes(keep.id)) return
    removed = { file: keep, draft: { ...draft.value } }
    discard()
  }

  function restored(ids: readonly string[]) {
    const back = removed
    if (!back || !ids.includes(back.file.id) || dirty.value) return
    removed = null
    restoring = true
    pinned.value = back.file
    draft.value = back.draft
    restoring = false
  }

  const { t } = useT()
  const stopReporting = beforeAccountLeave(() => Promise.resolve(opts.enabled && dirty.value
    ? [{ kind: 'lost' as const, what: file.value?.filename ?? '', text: `${t('mediaDetail.name')}: ${draft.value.filename}\n${t('mediaViewer.alt')}: ${draft.value.alt}` }]
    : []))
  if (getCurrentScope()) onScopeDispose(stopReporting)

  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (!dirty.value || isLeavingForAccount()) return
    e.preventDefault()
    e.returnValue = ''
  }
  if (opts.enabled && import.meta.client) {
    onBeforeRouteLeave(() => (!dirty.value || confirm(opts.leaveMessage())))
    onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
    onUnmounted(() => window.removeEventListener('beforeunload', onBeforeUnload))
  }

  return { file, selected, draft, dirty, diverged, saving, error, errorTone, clearError, discard, save, forget, restored }
}
