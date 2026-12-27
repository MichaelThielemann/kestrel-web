import type { RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import { preparePatterns } from './usePatternEngine'
import { useConfirmQuestion } from './useConfirmQuestion'
import { labelRevision, loadRevisions, readRevision, restoreRevision, type RestorePort } from '../actions/revisions'
import { toastUnexpected } from '../actions/steps/notify'
import type { BusyPort } from '../actions/types'
import type { DisplayText } from '../utils/display-text'
import { layoutRevisions } from '../utils/revision-lanes'
import { blockNamer, holdsSaved, type RestoreBaseline } from '../utils/revision-restore'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { findCollection } from '#kestrel-admin/utils/collections'
import { answeredPlaces } from '../utils/gap-notice'
import { placeName } from '../utils/gap-places'
import { lostRows, namedLoss } from '../utils/lost-parts'
import { showsContent, strayNamed, straysBeyond, straysIn } from '../utils/stray-values'
import { canRestoreStored } from '../utils/stored-version'
import fieldTypes from '#kestrel/field-types'

export const HISTORY_PAGE_SIZE = 50

export interface UsePageHistoryOptions {
  collection: string
  id: string
  locale: Ref<string>
  fieldLabels: Ref<Record<string, string>>
  /** The field of the collection that holds the blocks, empty when it has none. */
  blocksField: () => string
  onRestored: () => Promise<void> | void
  /** The `updatedAt` of the record as the editor holds it, sent with a restore; `null` when the account does not see it. */
  expectedUpdatedAt: () => number | null | undefined
  /** Whether a version of the entry is online. */
  online: () => boolean
  /** The saved record a restore takes the place of. */
  saved: () => RestoreBaseline
  /** Called when a restore was refused because the record was stored elsewhere since the editor read it. */
  onStale: () => Promise<void> | void
}

export function usePageHistory(opts: UsePageHistoryOptions) {
  const deps = useActionDeps()
  const ask = useConfirmQuestion()
  const { blocks: blockDefinitions } = useBlocks()
  const { schema } = useSchema()

  const items = ref<RevisionSummary[]>([])
  const head = ref<string | null>(null)
  const total = ref(0)
  const loading = ref(false)
  const loadingMore = ref(false)
  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const loadFailed = ref(false)
  const restoreError = ref<DisplayText | null>(null)
  const restoreRefused = ref(false)
  const restoreWarning = ref(false)
  const restoreRules = ref(false)
  const restoreBlock = ref<{ id: string; text: DisplayText } | null>(null)
  const selectedId = ref<string | null>(null)
  const detail = ref<RevisionDetail | null>(null)
  const detailLoading = ref(false)
  const compareId = ref<string | null>(null)
  const compareDetail = ref<RevisionDetail | null>(null)
  const compareLoading = ref(false)
  const compareError = ref<DisplayText | null>(null)

  function showError(message: DisplayText | null, fromLoad: boolean): void {
    error.value = message
    loadFailed.value = fromLoad && message !== null
  }

  const ops: BusyPort = {
    setBusy: (on) => {
      busy.value = on
    },
    busy: () => busy.value,
    setError: (message) => {
      showError(message, false)
    },
  }

  const restoreOps: RestorePort = {
    ...ops,
    setError: (message, tone) => {
      restoreError.value = message
      restoreWarning.value = tone === 'warning'
    },
    setRefused: (refused, rules = false) => {
      restoreRefused.value = refused
      restoreRules.value = rules
    },
  }

  function clearRestoreFailure(): void {
    restoreError.value = null
    restoreRefused.value = false
    restoreRules.value = false
  }

  const layout = computed(() => layoutRevisions(items.value, head.value))
  const hasMore = computed(() => items.value.length < total.value)
  const selected = computed(() => items.value.find((item) => item.id === selectedId.value) ?? null)
  const restoreBlocked = computed(() =>
    restoreBlock.value?.id === selectedId.value ? (restoreBlock.value?.text ?? null) : null,
  )

  function scope() {
    return { deps, collection: opts.collection, id: opts.id, locale: opts.locale.value }
  }

  async function read(revisionId: string) {
    let said: DisplayText | undefined
    const result = await runAction(readRevision, {
      ...scope(),
      revisionId,
      failed: (text) => {
        said = text
      },
    })
    toastUnexpected(deps, result)
    return { result, failure: result.ok ? null : (said ?? deps.t('revisions.loadFailed')) }
  }

  async function fetchDetail(revisionId: string): Promise<void> {
    detail.value = null
    if (!deps.capabilities.hasVerb(opts.collection, 'revision')) {
      if (loadFailed.value) showError(null, false)
      return
    }
    detailLoading.value = true
    const { result, failure } = await read(revisionId)
    if (selectedId.value !== revisionId) return
    detail.value = result.ok ? (result.result ?? null) : null
    if (failure !== null) showError(failure, true)
    else if (loadFailed.value) showError(null, false)
    detailLoading.value = false
  }

  async function compareWith(revisionId: string | null): Promise<void> {
    if (revisionId !== compareId.value) compareError.value = null
    compareId.value = revisionId
    compareDetail.value = null
    compareLoading.value = false
    if (revisionId === null || !deps.capabilities.hasVerb(opts.collection, 'revision')) return
    compareLoading.value = true
    const { result, failure } = await read(revisionId)
    if (compareId.value !== revisionId) return
    compareDetail.value = result.ok ? (result.result ?? null) : null
    compareError.value = failure
    compareLoading.value = false
  }

  async function open(revisionId: string): Promise<void> {
    selectedId.value = revisionId
    if (compareId.value === revisionId) void compareWith(null)
    await fetchDetail(revisionId)
  }

  async function select(revisionId: string): Promise<void> {
    if (selectedId.value === revisionId) return
    showError(null, false)
    await open(revisionId)
  }

  async function fetchPage(offset: number): Promise<boolean> {
    let said: DisplayText | undefined
    const result = await runAction(loadRevisions, {
      ...scope(),
      limit: HISTORY_PAGE_SIZE,
      offset,
      failed: (text) => {
        said = text
      },
    })
    toastUnexpected(deps, result)
    if (!result.ok || !result.result) {
      showError(said ?? deps.t('revisions.loadFailed'), true)
      return false
    }
    items.value = offset === 0 ? result.result.items : [...items.value, ...result.result.items]
    head.value = result.result.head
    total.value = result.result.total
    return true
  }

  async function reload(): Promise<void> {
    loading.value = true
    if (!loadFailed.value) showError(null, false)
    void compareWith(null)
    const loaded = await fetchPage(0)
    const next = loaded ? (items.value.find((item) => item.id === selectedId.value) ?? items.value[0]) : undefined
    if (!next) {
      loading.value = false
      if (!loaded) return
      showError(null, false)
      selectedId.value = null
      detail.value = null
      return
    }
    loading.value = loadFailed.value
    await open(next.id)
    loading.value = false
  }

  async function loadMore(): Promise<void> {
    if (loadingMore.value || !hasMore.value) return
    loadingMore.value = true
    await fetchPage(items.value.length)
    loadingMore.value = false
  }

  async function restore(revisionId: string): Promise<boolean> {
    clearRestoreFailure()
    const snapshot = detail.value?.id === revisionId ? (detail.value.snapshot ?? null) : null
    const blocks = snapshot?.[opts.blocksField()]
    const named = {
      fields: findCollection(schema.value, opts.collection)?.fields ?? {},
      blocks: blockDefinitions.value,
    }
    const lang = deps.lang?.() ?? 'en'
    const preparing = preparePatterns(named.fields, named.blocks)
    if (preparing) {
      if (busy.value) return false
      busy.value = true
      await preparing
      busy.value = false
    }
    const result = await runAction(restoreRevision, {
      ...scope(),
      revisionId,
      confirmed: true,
      online: opts.online(),
      fieldLabels: opts.fieldLabels.value,
      gapPlaces: (gaps) =>
        answeredPlaces(gaps, Object.keys(named.fields), snapshot, named, lang, deps.t, opts.locale.value),
      placeName: (pointer) => placeName(pointer, snapshot, named, lang, deps.t),
      blockName: blockNamer(blocks, named.blocks, lang, (n) => deps.t('revisions.restoreBlockUnnamed', { n })),
      ops: restoreOps,
      confirm: ask,
      lost: async (parts) => {
        const saved = opts.saved()
        const kept = await canRestoreStored(deps, {
          collection: opts.collection,
          id: opts.id,
          locale: opts.locale.value,
          kept: schema.value?.revisionsKept,
          adds: 1,
          isStored: (version) => holdsSaved(version, saved, opts.locale.value),
        })
        const held = (values: Readonly<Record<string, unknown>>) =>
          straysIn(values, Object.keys(snapshot ?? {}), opts.blocksField(), { ...named, fieldTypes })
        const loss = namedLoss(parts, straysBeyond(held(saved.savedValues), held(snapshot ?? {})), (place) =>
          strayNamed(saved.savedValues, place, opts.blocksField(), { ...named, fieldTypes }),
        )
        return {
          total: loss.named.length + loss.more,
          rows: lostRows(deps.t, lang, [{ parts: loss.named, document: saved.savedValues }], named),
          more: loss.more,
          unread: loss.unread.map((pointer) => placeName(pointer, saved.savedValues, named, lang, deps.t)),
          before: kept === true ? 'versions' : null,
          shows: loss.unread.length > 0 || loss.named.some(showsContent),
        }
      },
      expectedUpdatedAt: opts.expectedUpdatedAt(),
      onStale: async () => {
        await opts.onStale()
        await reload()
      },
      refresh: async () => {
        await opts.onRestored()
        await reload()
      },
    })
    toastUnexpected(deps, result)
    if (!result.ok && restoreRules.value && restoreError.value !== null)
      restoreBlock.value = { id: revisionId, text: restoreError.value }
    else if (result.ok) restoreBlock.value = null
    return result.ok
  }

  async function saveLabel(revisionId: string, label: string | null): Promise<boolean> {
    const result = await runAction(labelRevision, { ...scope(), revisionId, label, ops })
    toastUnexpected(deps, result)
    if (!result.ok || !result.result) return false
    const summary = result.result
    items.value = items.value.map((item) => (item.id === summary.id ? { ...item, label: summary.label } : item))
    if (detail.value && detail.value.id === summary.id) detail.value = { ...detail.value, label: summary.label }
    return true
  }

  return {
    items,
    head,
    total,
    loading,
    loadingMore,
    busy,
    error,
    loadFailed,
    restoreError,
    restoreRefused,
    restoreWarning,
    restoreBlocked,
    clearRestoreFailure,
    selectedId,
    selected,
    detail,
    detailLoading,
    compareId,
    compareDetail,
    compareLoading,
    compareError,
    compareWith,
    layout,
    hasMore,
    reload,
    loadMore,
    select,
    restore,
    saveLabel,
  }
}
