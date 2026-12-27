import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { leavesContent } from '../utils/route-update'
import type { MediaItem } from '#kestrel-admin/types/api'
import { renameMedia } from '#kestrel-admin/actions/media'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { DisplayText } from '../utils/display-text'
import {
  draftChanged,
  draftOf,
  draftSave,
  emptyDraft,
  followStored,
  type MediaDetailDraft,
} from '../utils/media-detail'
import { metaOf, noMeta, type MediaMetaBase } from '../utils/media-meta'
import type { MediaSelection } from './useMediaSelection'
import type { MediaTextOutcome, MediaTextSaver, MediaWrite } from './useMediaTextSave'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { fileQuestion } from '../utils/questions'
import { originsForSave, storedOriginsOf } from '../utils/text-origin'

export interface UseMediaDetailOptions {
  /** Only the library page shows the column; elsewhere nothing is selected for it and no leave guard is set. */
  enabled: boolean
  selection: Pick<MediaSelection, 'selectedItems'>
  files: Ref<MediaItem[]>
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  /** Stores the alt text and asks when somebody else changed it too. */
  texts: MediaTextSaver
  /** The last inline error the ops port reported, shown when a save fails. */
  opError: Ref<DisplayText | null>
  /** `warning` while the last refusal is an expected one, such as a name that is taken. */
  opErrorTone: Ref<'warning' | null>
  saveFailed: () => string
}

interface ReadVersion extends MediaDetailDraft {
  texts: MediaMetaBase
  origins: ReturnType<typeof storedOriginsOf>
}

const readVersion = (file: MediaItem | null): ReadVersion =>
  file
    ? { ...draftOf(file), texts: metaOf(file), origins: storedOriginsOf(file) }
    : { ...emptyDraft(), texts: noMeta(), origins: storedOriginsOf({}) }

/** The file the detail column shows, the draft of its name and alt text, and the save flow. While the draft holds unsaved input the column stays on that file when the selection moves; the draft lives here so it outlasts the column switching between side panel and dialog. A save renames first, then writes the alt text of the default language, both for the version the draft began on. */
export function useMediaDetail(opts: UseMediaDetailOptions) {
  const { primary } = useContentLocales()
  const { schema } = useSchema()
  const base = shallowRef<ReadVersion>(readVersion(null))
  const draft = ref<MediaDetailDraft>(emptyDraft())
  const pinned = shallowRef<MediaItem | null>(null)
  const running = ref(false)
  const saving = computed(() => running.value && opts.texts.question.value === null)
  const error = ref<DisplayText>('')
  const errorTone = ref<'warning' | null>(null)
  const goneId = ref<string | null>(null)
  let removed: { file: MediaItem; base: ReadVersion; draft: MediaDetailDraft } | null = null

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
  const gone = computed(() => goneId.value !== null && goneId.value === file.value?.id)
  const diverged = computed(() => dirty.value && file.value !== null && selected.value?.id !== file.value.id)

  let resetting = false
  let restoring = false
  function syncPin() {
    if (restoring) return
    pinned.value = dirty.value ? (pinned.value ?? file.value) : null
  }
  watch(
    dirty,
    () => {
      if (!resetting) syncPin()
    },
    { flush: 'sync' },
  )

  let lastId: string | null = null
  watch(
    () => [file.value?.id ?? null, file.value?.filename, file.value?.alt, file.value?.updatedAt] as const,
    ([id]) => {
      if (id === lastId) begin(followStored(base.value, draft.value, readVersion(file.value)))
      else beginOn(file.value)
      lastId = id
    },
    { immediate: true, flush: 'sync' },
  )

  function beginOn(stored: MediaItem | null) {
    const version = readVersion(stored)
    begin({ base: version, draft: { filename: version.filename, alt: version.alt } })
  }

  function begin(next: { base: ReadVersion; draft: MediaDetailDraft }) {
    resetting = true
    base.value = next.base
    if (next.draft.filename !== draft.value.filename || next.draft.alt !== draft.value.alt) draft.value = next.draft
    resetting = false
    syncPin()
  }

  function clearError() {
    if (!error.value) return
    error.value = ''
    errorTone.value = null
    opts.ops.setError?.(null)
  }
  watch(draft, clearError, { deep: true })
  watch(
    opts.files,
    (files) => {
      if (!files.some((listed) => listed.id === goneId.value)) return
      goneId.value = null
      clearError()
    },
    { flush: 'sync' },
  )

  function discard() {
    goneId.value = null
    beginOn(file.value)
  }

  async function save() {
    const target = file.value
    if (!target || running.value || !dirty.value || gone.value) return
    const version = base.value
    const sent = draft.value
    const { filename, alt } = draftSave(version, sent)
    const { deps, ops, refresh } = opts
    running.value = true
    error.value = ''
    errorTone.value = null
    ops.setError?.(null)
    const rename: MediaWrite | undefined =
      filename === undefined
        ? undefined
        : {
            input: { filename },
            send: async (expectedUpdatedAt, reload = refresh) => {
              const result = await runAction(renameMedia, {
                deps,
                target: {
                  kind: 'file-rename',
                  id: target.id,
                  filename,
                  ...(expectedUpdatedAt === undefined ? {} : { expectedUpdatedAt }),
                },
                settlesGone: true,
                ops,
                refresh: reload,
              })
              if (!opts.texts.isLeft()) toastUnexpected(deps, result)
              return result.ok ? { ok: true, ...(result.result?.item ? { result: result.result.item } : {}) } : result
            },
          }
    const named = { name: target.filename, locale: primary.value }
    let outcome: MediaTextOutcome = { kind: 'saved', item: null, merged: false }
    if (alt !== undefined) {
      const origins =
        schema.value?.mediaTextOrigin === true ? originsForSave({ alt }, {}, { alt: version.origins.alt }) : {}
      outcome = await opts.texts.save({
        id: target.id,
        ...named,
        fields: { alt },
        base: version.texts,
        origins,
        ...(rename ? { first: rename } : {}),
      })
      if (outcome.kind === 'saved') {
        const { item } = outcome
        const listed = file.value
        if (item && draft.value === sent && listed?.id === target.id)
          beginOn(listed.updatedAt > item.updatedAt ? listed : item)
        if (outcome.merged) deps.toast.success(deps.t('toast.savedMerged'))
      }
    } else if (rename) {
      const result = await rename.send()
      if (!result.ok) outcome = await opts.texts.settle(named, rename, result)
    }
    running.value = false
    if (outcome.kind === 'gone') goneId.value = target.id
    if (outcome.kind !== 'saved') {
      error.value = opts.opError.value ?? opts.saveFailed()
      errorTone.value = opts.opError.value ? opts.opErrorTone.value : null
    }
  }

  function forget(ids: readonly string[]) {
    const keep = pinned.value
    if (!keep || !ids.includes(keep.id)) return
    removed = { file: keep, base: base.value, draft: { ...draft.value } }
    discard()
  }

  function restored(ids: readonly string[]) {
    const back = removed
    if (!back || !ids.includes(back.file.id) || dirty.value) return
    removed = null
    restoring = true
    pinned.value = back.file
    restoring = false
    begin(followStored(back.base, back.draft, readVersion(file.value)))
  }

  const { t } = useT()
  const stopReporting = beforeAccountLeave(() =>
    Promise.resolve(
      opts.enabled && dirty.value
        ? [
            {
              kind: 'lost' as const,
              what: file.value?.filename ?? '',
              text: `${t('mediaDetail.name')}: ${draft.value.filename}\n${t('mediaViewer.alt')}: ${draft.value.alt}`,
            },
          ]
        : [],
    ),
  )
  if (getCurrentScope()) onScopeDispose(stopReporting)

  if (opts.enabled && import.meta.client)
    useUnsavedGuard(
      () => dirty.value,
      () => fileQuestion(t, file.value?.filename ?? '', gone.value),
      { updateDrops: leavesContent, saving: () => saving.value },
    )

  const editedName = () => (draft.value.filename === base.value.filename ? null : (file.value?.id ?? null))

  return {
    file,
    selected,
    draft,
    dirty,
    editedName,
    diverged,
    gone,
    saving,
    error,
    errorTone,
    clearError,
    discard,
    save,
    forget,
    restored,
  }
}
