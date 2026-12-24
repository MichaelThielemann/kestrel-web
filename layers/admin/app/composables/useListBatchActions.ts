import { computed, ref, watch, type ComputedRef } from 'vue'
import type { ReferenceTo } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { bulkDelete, bulkSetStatus, previewBulkDelete } from '../actions/list'
import { itemReasonDisplay, toastUnexpected, type ItemNames } from '../actions/steps/notify'
import { boundaryCast } from '#kestrel/cast'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { answeredPlaces } from '../utils/gap-notice'
import { gapGroups } from '../utils/gap-places'
import { withMessage } from '../utils/display-text'
import type { EachItemResult, EachReport } from '../actions/types'
import { isAnsweredRefusal } from '../utils/api-failure'
import { liveProbe } from '../utils/live-probe'
import { isVersionUnknown } from '../utils/save-conflict'
import { bulkSteps, stateLabel, type BulkStep } from '../utils/workflow-transitions'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import type { BatchDeleteReport } from '../utils/collection-ops'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

/** A record the server refused to delete, with the records that refer to it. */
export interface DeleteConflict { id: string; refs: ReferenceTo[] }

/** An entry the publish dialog could not publish: why, and whether that is an expected refusal such as a missing permission. */
export interface PublishFailure { id: string; reason: DisplayText; refused: boolean; gone?: boolean }

const isRefused = (item: EachItemResult<unknown>): boolean => isAnsweredRefusal(item) || isVersionUnknown(item)

export function useListBatchActions(
  collection: ComputedRef<string>,
  refetch: () => void | Promise<void>,
  workflow: ComputedRef<Workflow | undefined>,
  names?: ItemNames,
  updatedAtOf: (id: string) => number | null = () => null,
  open?: (id: string) => void,
  stateOf: (id: string) => string | undefined = () => undefined,
) {
  const deps = useActionDeps()
  const { t, lang } = useT()
  const { schema } = useSchema()

  const def = computed(() => schema.value?.collections.find((c) => c.name === collection.value))
  const steps = computed(() => (def.value?.transitions === undefined ? undefined : bulkSteps(def.value, t, lang.value)))
  const step = ref<BulkStep | null>(null)
  const kept = ref<readonly string[]>([])

  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const errorTone = ref<'warning' | null>(null)
  const ops = {
    setBusy: (on: boolean) => { busy.value = on },
    busy: () => busy.value,
    setError: (message: DisplayText | null, tone?: 'warning') => { error.value = message; errorTone.value = message === null ? null : (tone ?? null) },
  }

  const deleteOpen = ref(false)
  const deleteReport = ref<BatchDeleteReport | null>(null)
  const deleteIds = ref<string[]>([])
  const deleteConflicts = ref<DeleteConflict[]>([])
  const deleteOutcome = ref<{ done: number; total: number } | null>(null)

  const deleteName = computed(() => (deleteIds.value.length === 1 && deleteIds.value[0] !== undefined ? names?.(deleteIds.value[0]) : undefined))

  const checking = ref(false)

  async function askDelete(ids: string[], locale?: string) {
    if (!ids.length || busy.value) return
    deleteIds.value = ids
    deleteConflicts.value = []
    deleteOutcome.value = null
    const capabilities = schema.value?.collections.find((c) => c.name === collection.value)?.capabilities
    const live = liveProbe(schema.value, collection.value)
    ops.setBusy(true)
    checking.value = true
    try {
      const r = await runAction(previewBulkDelete, {
        deps, collection: collection.value, ids, capability: capabilities?.referrers, many: capabilities?.referrersMany,
        live, locales: schema.value?.locales.all, shown: locale,
        knownPublic: (id) => live !== undefined && stateOf(id) === live.state,
      })
      toastUnexpected(deps, r)
      deleteReport.value = r.ok ? (r.result ?? null) : null
      deleteOpen.value = true
    } finally {
      ops.setBusy(false)
      checking.value = false
    }
  }

  async function confirmDelete() {
    deleteConflicts.value = []
    const report = deleteReport.value
    const staying = new Set(report?.blocked.map((entry) => entry.id))
    const r = await runAction(bulkDelete, {
      deps, collection: collection.value, ids: report?.order.filter((id) => !staying.has(id)) ?? deleteIds.value, confirmed: true, names, ops, refresh: refetch,
      onConflict: (id, refs) => { deleteConflicts.value = [...deleteConflicts.value, { id, refs }] },
    })
    toastUnexpected(deps, r)
    deleteOutcome.value = { done: r.ok ? (r.result?.succeeded ?? 0) : 0, total: deleteIds.value.length }
    if (r.ok && !deleteConflicts.value.length) deleteOpen.value = false
  }

  const publishOpen = ref(false)
  const publishIds = ref<string[]>([])
  const publishLocale = ref<string | undefined>(undefined)
  const publishFailures = ref<PublishFailure[]>([])
  const publishDone = ref(0)
  const publishVersions = ref<Record<string, number | null>>({})
  const publishUpdatedAt = (id: string): number | null => publishVersions.value[id] ?? null

  watch(publishOpen, (isOpen) => {
    const n = publishDone.value
    if (isOpen || n === 0) return
    publishDone.value = 0
    const chosen = step.value
    deps.toast.success(chosen === null ? t(publishLive.value ? 'list.publishDone' : 'list.unpublishDone', { n }) : t('list.stepDone', { action: chosen.label, n }))
  })


  const publishLive = ref(true)

  const publishNames = ref<Record<string, string | undefined>>({})
  const publishName = (id: string): string | undefined => publishNames.value[id]

  const withdraws = computed(() => (step.value === null ? !publishLive.value : step.value.offLive === true))
  const statesGoing = computed(() => (withdraws.value ? publishIds.value.map((id) => stateOf(id)) : []))
  const offline = computed(() => statesGoing.value.filter((state) => state !== undefined && state === workflow.value?.live).length)

  const notes = computed(() => {
    const collectionDef = def.value
    const current = workflow.value
    const chosen = step.value
    if (collectionDef === undefined || current === undefined) return []
    const target = chosen?.transition.to ?? (publishLive.value ? current.live : current.draft)
    const label = (state: string) => stateLabel(collectionDef, state, t, lang.value)
    const from = (chosen?.transition.from ?? [])
      .map((state) => t('list.stateQuoted', { state: label(state) }))
      .reduce((all, next) => (all === '' ? next : t('list.stateChoice', { first: all, next })), '')
    const counts = new Map<string, number>()
    for (const state of kept.value) counts.set(state, (counts.get(state) ?? 0) + 1)
    const hidden = statesGoing.value.filter((state) => state !== undefined && state !== current.live).length
    const unknown = statesGoing.value.filter((state) => state === undefined).length
    const staying = [...counts]
      .sort(([a], [b]) => Number(b === target) - Number(a === target))
      .map(([state, n]) => {
        const params = { n, state: label(state) }
        if (chosen === null || state === target) return t(`list.stepAlready_${pluralRule(lang.value, n)}`, params)
        return t(`list.stepElsewhere_${pluralRule(lang.value, n)}`, { ...params, action: chosen.label, from })
      })
    return [
      ...staying,
      ...(hidden > 0 ? [t(`list.notPublic_${pluralRule(lang.value, hidden)}`, { n: hidden, state: label(target) })] : []),
      ...(unknown > 0 ? [t(publishIds.value.length === 1 ? 'list.stateUnknown_single' : `list.stateUnknown_${pluralRule(lang.value, unknown)}`, { n: unknown })] : []),
    ]
  })

  async function runSetStatus(ids: string[], live: boolean, locale: string | undefined, inDialog: boolean, comment = ''): Promise<EachReport<unknown> | null> {
    const current = workflow.value
    if (!current) return null
    const chosen = step.value
    const r = await runAction(bulkSetStatus, {
      deps, collection: collection.value, ids, workflow: current, live, confirmed: true, inline: inDialog, locale, names, updatedAtOf: inDialog ? publishUpdatedAt : updatedAtOf, ...(open ? { open } : {}), ops, refresh: refetch,
      ...(chosen === null ? {} : { transition: chosen.transition, action: chosen.label, comment }),
    })
    toastUnexpected(deps, r)
    return r.ok ? (r.result ?? null) : null
  }

  function openDialog(ids: string[], locale: string | undefined) {
    publishIds.value = ids
    publishVersions.value = Object.fromEntries(ids.map((id) => [id, updatedAtOf(id)]))
    publishNames.value = Object.fromEntries(ids.map((id) => [id, names?.(id)]))
    publishLocale.value = locale
    publishFailures.value = []
    publishDone.value = 0
    publishOpen.value = true
  }

  function sortOut(ids: string[], changes: (state: string) => boolean): string[] {
    const staying: string[] = []
    const changeable = ids.filter((id) => {
      const state = stateOf(id)
      if (state === undefined || changes(state)) return true
      staying.push(state)
      return false
    })
    kept.value = staying
    return changeable
  }

  async function askStep(ids: string[], name: string, locale?: string) {
    const chosen = steps.value?.find((candidate) => candidate.transition.name === name)
    if (chosen === undefined || !ids.length) return
    const changeable = sortOut(ids, (state) => chosen.transition.from.includes(state))
    step.value = chosen
    publishLive.value = chosen.toLive
    if (ids.length === 1 && changeable.length === 1 && chosen.transition.comment === 'none') {
      await runSetStatus(changeable, chosen.toLive, locale, false)
      return
    }
    openDialog(changeable, locale)
  }

  async function setStatus(ids: string[], live: boolean, locale?: string) {
    const current = workflow.value
    if (!current || !ids.length) return
    step.value = null
    publishLive.value = live
    const changeable = sortOut(ids, (state) => state !== (live ? current.live : current.draft))
    if (ids.length === 1 && changeable.length === 1) {
      await runSetStatus(changeable, live, locale, false)
      return
    }
    openDialog(changeable, locale)
  }

  function publishReason(item: EachItemResult<unknown>): DisplayText {
    const reason = itemReasonDisplay(deps.t, item)
    const { gaps } = item.details?.reason === 'incomplete' ? boundaryCast<{ gaps?: unknown }>(item.details, 'json') : { gaps: undefined }
    const fields = def.value?.fields ?? {}
    const places = answeredPlaces(gaps, Object.keys(fields), null, { fields, blocks: useBlocks().blocks.value }, lang.value, deps.t, publishLocale.value)
    if (!places) return reason
    const count = gapGroups(gaps).reduce((sum, group) => sum + group.total, 0)
    return withMessage(reason, () => deps.t(count === 1 ? 'gaps.empty_one' : 'gaps.empty', { places }))
  }

  async function confirmPublish(comment = '') {
    const refused = publishFailures.value.filter((failure) => failure.refused)
    const ids = publishFailures.value.length ? publishFailures.value.filter((failure) => !failure.refused).map((failure) => failure.id) : publishIds.value
    if (!ids.length) return
    const report = await runSetStatus(ids, publishLive.value, publishLocale.value, true, comment)
    if (report === null) return
    publishDone.value += report.succeeded
    const failed = report.results
      .filter((item) => !item.ok)
      .map((item) => (item.code === 'NOT_FOUND'
        ? { id: item.id, reason: t('list.entryGone'), refused: true, gone: true }
        : { id: item.id, reason: publishReason(item), refused: isRefused(item) }))
    if (!failed.length && !refused.length) {
      publishOpen.value = false
      return
    }
    publishFailures.value = publishIds.value.flatMap((id) => [...refused, ...failed].filter((failure) => failure.id === id))
  }

  return {
    busy, error, errorTone, deleteOpen, deleteReport, deleteName, checking, deleteConflicts, deleteOutcome, askDelete, confirmDelete,
    steps, step, notes, offline, publishLive, askStep, setStatus, publishOpen, publishIds, publishLocale, publishFailures, publishDone, publishUpdatedAt, publishName, confirmPublish,
  }
}
