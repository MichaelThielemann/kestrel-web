import type { RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import { labelRevision, loadRevisions, readRevision, restoreRevision, type RestorePort } from '../actions/revisions'
import { toastUnexpected } from '../actions/steps/notify'
import type { BusyPort } from '../actions/types'
import type { DisplayText } from '../utils/display-text'
import { layoutRevisions } from '../utils/revision-lanes'
import { blockNamer } from '../utils/revision-restore'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { findCollection } from '#kestrel-admin/utils/collections'
import { answeredPlaces } from '../utils/gap-notice'

export const HISTORY_PAGE_SIZE = 50

export interface UsePageHistoryOptions {
  collection: string
  id: string
  locale: Ref<string>
  fieldLabels: Ref<Record<string, string>>
  /** The field of the collection that holds the blocks, empty when it has none. */
  blocksField: () => string
  onRestored: () => Promise<void> | void
  /** The `updatedAt` of the record as the editor holds it, sent with a restore. */
  expectedUpdatedAt: () => number | null
  /** Whether a version of the entry is online. */
  online: () => boolean
  /** Called when a restore was refused because the record was stored elsewhere since the editor read it. */
  onStale: () => Promise<void> | void
}

export function usePageHistory(opts: UsePageHistoryOptions) {
  const deps = useActionDeps()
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
  const restoreBlock = ref<{ id: string, text: DisplayText } | null>(null)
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
    setBusy: (on) => { busy.value = on },
    busy: () => busy.value,
    setError: (message) => { showError(message, false) },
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
  const restoreBlocked = computed(() => (restoreBlock.value?.id === selectedId.value ? restoreBlock.value?.text ?? null : null))

  function scope() {
    return { deps, collection: opts.collection, id: opts.id, locale: opts.locale.value }
  }

  async function fetchDetail(revisionId: string): Promise<void> {
    detail.value = null
    if (!deps.capabilities.hasVerb(opts.collection, 'revision')) return
    detailLoading.value = true
    const result = await runAction(readRevision, { ...scope(), revisionId })
    toastUnexpected(deps, result)
    if (selectedId.value !== revisionId) return
    detail.value = result.ok ? (result.result ?? null) : null
    if (!result.ok) showError(result.error, true)
    detailLoading.value = false
  }

  async function compareWith(revisionId: string | null): Promise<void> {
    if (revisionId !== compareId.value) compareError.value = null
    compareId.value = revisionId
    compareDetail.value = null
    compareLoading.value = false
    if (revisionId === null || !deps.capabilities.hasVerb(opts.collection, 'revision')) return
    compareLoading.value = true
    const result = await runAction(readRevision, { ...scope(), revisionId })
    toastUnexpected(deps, result)
    if (compareId.value !== revisionId) return
    compareDetail.value = result.ok ? (result.result ?? null) : null
    compareError.value = result.ok ? null : result.error
    compareLoading.value = false
  }

  async function select(revisionId: string): Promise<void> {
    if (selectedId.value === revisionId) return
    selectedId.value = revisionId
    if (compareId.value === revisionId) void compareWith(null)
    showError(null, false)
    await fetchDetail(revisionId)
  }

  async function fetchPage(offset: number): Promise<boolean> {
    const result = await runAction(loadRevisions, { ...scope(), limit: HISTORY_PAGE_SIZE, offset })
    toastUnexpected(deps, result)
    if (!result.ok || !result.result) {
      showError(result.ok ? deps.t('revisions.loadFailed') : result.error, true)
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
    loading.value = false
    if (!loaded) return
    showError(null, false)
    const next = items.value.find((item) => item.id === selectedId.value) ?? items.value[0]
    if (!next) {
      selectedId.value = null
      detail.value = null
      return
    }
    selectedId.value = null
    await select(next.id)
  }

  async function loadMore(): Promise<void> {
    if (loadingMore.value || !hasMore.value) return
    loadingMore.value = true
    await fetchPage(items.value.length)
    loadingMore.value = false
  }

  async function restore(revisionId: string): Promise<boolean> {
    clearRestoreFailure()
    const blocks = detail.value?.id === revisionId ? detail.value.snapshot?.[opts.blocksField()] : undefined
    const result = await runAction(restoreRevision, {
      ...scope(),
      revisionId,
      confirmed: true,
      online: opts.online(),
      fieldLabels: opts.fieldLabels.value,
      gapPlaces: (gaps) => {
        const fields = findCollection(schema.value, opts.collection)?.fields ?? {}
        const snapshot = detail.value?.id === revisionId ? detail.value.snapshot ?? {} : {}
        return answeredPlaces(gaps, Object.keys(fields), snapshot, { fields, blocks: blockDefinitions.value }, deps.lang?.() ?? 'en', deps.t, opts.locale.value)
      },
      blockName: blockNamer(blocks, blockDefinitions.value, deps.lang?.() ?? 'en', (n) => deps.t('revisions.restoreBlockUnnamed', { n })),
      ops: restoreOps,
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
    if (!result.ok && restoreRules.value && restoreError.value !== null) restoreBlock.value = { id: revisionId, text: restoreError.value }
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

  return { items, head, total, loading, loadingMore, busy, error, loadFailed, restoreError, restoreRefused, restoreWarning, restoreBlocked, clearRestoreFailure, selectedId, selected, detail, detailLoading, compareId, compareDetail, compareLoading, compareError, compareWith, layout, hasMore, reload, loadMore, select, restore, saveLabel }
}
