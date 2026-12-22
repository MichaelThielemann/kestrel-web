import type { Ref } from 'vue'
import type { Document } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { apiErrorCode, apiErrorDetails } from '#kestrel-core/app/utils/api-error'
import type { ActionDeps } from '../actions/types'
import type { DisplayText } from '../utils/display-text'
import { applyRefusal, isCopyView, overlayCopy } from '../utils/working-copy'
import type { WorkingCopyState, WorkingCopyView } from '../utils/working-copy'

export interface UseWorkingCopyOptions {
  deps: ActionDeps
  collection: string
  id: string
  locale: Ref<string>
  mode: Ref<'multi' | 'single'>
  workflow: Ref<Workflow | undefined>
  dirty: () => boolean
  /** Saves the form like the save button and tells whether it was stored. */
  save: () => Promise<boolean>
  reload: () => Promise<void>
  warn: (message: DisplayText) => void
  /** Whether applying a copy needs a person other than those who saved into it. */
  fourEyes: () => boolean
  pageChanged: (copy: WorkingCopyView, base: Record<string, unknown> | null | undefined) => Promise<void>
}

/**
 * The working copy of a live entry: what the editor shows while one exists, how a save, an apply and a discard reach
 * the backend, and why an apply is refused. The editor reads the entry through `overlay`, so everything that loads or
 * re-reads it sees the copy over the live fields.
 */
export function useWorkingCopy(opts: UseWorkingCopyOptions) {
  const { deps, collection, id, locale, workflow } = opts
  const { api, capabilities, t } = deps
  const copy = shallowRef<WorkingCopyView | null>(null)
  const live = ref(false)
  const applying = ref(false)
  const discarding = ref(false)
  const discardOpen = ref(false)
  const blocked = ref<'sameActor' | null>(null)
  const rebasing = ref<number | null>(null)
  let liveRow: Document | null = null

  const enabled = computed(() => opts.mode.value === 'multi' && id !== 'new' && capabilities.hasVerb(collection, 'saveWorkingCopy'))
  const pending = computed(() => copy.value !== null)
  const canApply = computed(() => enabled.value && live.value && pending.value && capabilities.hasVerb(collection, 'applyWorkingCopy'))
  const noRight = computed(() => enabled.value && live.value && pending.value && !capabilities.hasVerb(collection, 'applyWorkingCopy'))
  const canDiscard = computed(() => enabled.value && pending.value && capabilities.hasVerb(collection, 'discardWorkingCopy'))
  watch(() => copy.value?.updatedAt, () => { blocked.value = null })

  function statusOf(row: Document): unknown {
    const field = workflow.value?.field
    return field === undefined ? undefined : Reflect.get(row, field)
  }

  async function overlay(row: Document, background: boolean): Promise<Document> {
    liveRow = row
    copy.value = null
    live.value = false
    const current = workflow.value
    if (!enabled.value || current === undefined) return row
    live.value = statusOf(row) === current.live
    try {
      const answer = await api<unknown>(capabilities.verbRoute(collection, 'workingCopy', { id }), { query: { locale: locale.value }, ...(background ? { background } : {}) })
      copy.value = isCopyView(answer) ? answer : null
    } catch (e) {
      if (apiErrorCode(e) !== 'FORBIDDEN') throw e
    }
    return copy.value !== null && live.value ? overlayCopy(row, copy.value, current.field) : row
  }

  function writesCopy(dirtyKeys: readonly string[]): boolean {
    const field = workflow.value?.field
    return enabled.value && live.value && (field === undefined || !dirtyKeys.includes(field))
  }

  function adopt(saved: unknown): Document | null {
    if (!isCopyView(saved) || liveRow === null || workflow.value === undefined) return null
    copy.value = saved
    rebasing.value = null
    return overlayCopy(liveRow, saved, workflow.value.field)
  }

  async function apply(): Promise<void> {
    const current = copy.value
    if (!canApply.value || current === null || applying.value) return
    applying.value = true
    try {
      if (opts.dirty() && !(await opts.save())) return
      const saved = copy.value
      if (saved === null) return
      await api(capabilities.verbRoute(collection, 'applyWorkingCopy', { id }), { query: { locale: locale.value, expectedUpdatedAt: saved.updatedAt } })
      deps.toast.success(t('workingCopy.applied'))
      await opts.reload()
    } catch (e) {
      const details = apiErrorDetails(e)
      const refusal = applyRefusal({ code: apiErrorCode(e), details })
      if (refusal === 'sameActor') {
        blocked.value = 'sameActor'
        return
      }
      if (refusal === null) throw e
      if (refusal === 'pageChanged') {
        await opts.pageChanged(current, details?.base)
        return
      }
      await opts.reload()
      opts.warn(t('workingCopy.applyCopyChanged'))
    } finally {
      applying.value = false
    }
  }

  async function baseSnapshot(from: WorkingCopyView): Promise<Record<string, unknown> | null> {
    if (from.baseRevisionId === null || !capabilities.hasVerb(collection, 'revision')) return null
    try {
      const detail = await api<{ snapshot?: Record<string, unknown> | null }>(capabilities.verbRoute(collection, 'revision', { id, revisionId: from.baseRevisionId }), { query: { locale: locale.value } })
      return detail.snapshot ?? null
    } catch (e) {
      if (['NOT_FOUND', 'FORBIDDEN'].includes(apiErrorCode(e) ?? '')) return null
      throw e
    }
  }

  function setLive(row: Document): void {
    liveRow = row
    live.value = workflow.value !== undefined && statusOf(row) === workflow.value.live
  }

  async function discard(): Promise<void> {
    const current = copy.value
    if (!canDiscard.value || current === null || discarding.value) return
    discarding.value = true
    try {
      await api(capabilities.verbRoute(collection, 'discardWorkingCopy', { id }), { query: { locale: locale.value, expectedUpdatedAt: current.updatedAt } })
      discardOpen.value = false
      deps.toast.success(t('workingCopy.discarded'))
      await opts.reload()
    } catch (e) {
      if (apiErrorCode(e) !== 'CONFLICT') throw e
      discardOpen.value = false
      await opts.reload()
      opts.warn(t('workingCopy.discardStale'))
    } finally {
      discarding.value = false
    }
  }

  const view = computed<WorkingCopyState>(() => ({
    pending: pending.value,
    mine: copy.value?.mine ?? false,
    live: live.value,
    canApply: canApply.value,
    canDiscard: canDiscard.value,
    blocked: noRight.value ? 'noRight' : blocked.value ?? (opts.fourEyes() && (copy.value?.mine ?? false) ? 'sameActor' : null),
    applying: applying.value,
    discarding: discarding.value,
  }))

  return { enabled, copy, live, view, rebasing, baseSnapshot, setLive, startRebase: (from: WorkingCopyView) => { rebasing.value = from.updatedAt }, endRebase: () => { rebasing.value = null }, overlay, writesCopy, adopt, apply, discard, discardOpen, askDiscard: () => { discardOpen.value = true } }
}
