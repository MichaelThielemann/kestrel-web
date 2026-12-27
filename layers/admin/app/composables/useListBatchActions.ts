import { computed, ref, shallowRef, watch, type ComputedRef } from 'vue'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { bulkSetStatus } from '../actions/list'
import { toastUnexpected, type ItemNames } from '../actions/steps/notify'
import type { EachReport } from '../actions/types'
import { versionHiddenReason, versionHiddenText } from '../utils/api-failure'
import { doneText, type BulkVerb } from '../utils/bulk-outcome'
import { entryFailure, type EntryFailure } from '../utils/bulk-result'
import { formatCount } from '../utils/count-format'
import { largestPerPage } from '../utils/kestrel/list-limits'
import type { SelectionFacts, ShownFacts } from '../utils/selection-facts'
import { bulkSteps, stateLabel, type BulkStep } from '../utils/workflow-transitions'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { bulkOriginOf, useBulkStart } from '#kestrel-admin/composables/useBulkStart'
import { useEntryReason } from '#kestrel-admin/composables/useEntryReason'
import { useListDelete } from '#kestrel-admin/composables/useListDelete'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

/** What a list knows of its entries, for the actions on them. */
export interface ListedEntries {
  nameOf?: ItemNames
  updatedAtOf?: (id: string) => number | null
  stateOf?: (id: string) => string | undefined
  /** Whether the entry has a working copy in the listed language. */
  copyOf?: (id: string) => boolean | undefined
  /** How many entries the collection has. */
  total?: () => number | undefined
  shownFacts?: (ids: readonly string[]) => ShownFacts
}

export function useListBatchActions(
  collection: ComputedRef<string>,
  refetch: () => void | Promise<void>,
  workflow: ComputedRef<Workflow | undefined>,
  listed: ListedEntries = {},
  { open, onStarted = () => {} }: { open?: (id: string) => void; onStarted?: () => void } = {},
) {
  const {
    nameOf: names,
    updatedAtOf = () => null,
    stateOf = () => undefined,
    shownFacts = () => ({ elsewhere: 0 }),
  } = listed
  const deps = useActionDeps()
  const { t, lang } = useT()
  const { schema } = useSchema()

  const def = computed(() => schema.value?.collections.find((c) => c.name === collection.value))
  const steps = computed(() => (def.value?.transitions === undefined ? undefined : bulkSteps(def.value, t, lang.value)))
  const step = ref<BulkStep | null>(null)
  const reasonOf = useEntryReason(() => def.value)
  const kept = ref<readonly string[]>([])
  const locked = computed(() => (def.value?.versionHidden === true ? versionHiddenText(t) : undefined))
  const lockedReason = computed(() => (locked.value === undefined ? undefined : versionHiddenReason(t)))

  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const errorTone = ref<'warning' | null>(null)
  const ops = {
    setBusy: (on: boolean) => {
      busy.value = on
    },
    busy: () => busy.value,
    setError: (message: DisplayText | null, tone?: 'warning') => {
      error.value = message
      errorTone.value = message === null ? null : (tone ?? null)
    },
  }

  const bulk = useBulkStart()
  const mostInTab = () => largestPerPage(deps.capabilities.verbMaxLimit(collection.value, 'listAll'))
  const { deleteOpen, ...deletion } = useListDelete({
    collection: def,
    name: collection,
    ops,
    refresh: refetch,
    listed: { ...listed, updatedAtOf, stateOf, shownFacts },
    bulk,
    mostInTab,
    onStarted,
    locked: () => locked.value !== undefined,
  })

  const publishOpen = ref(false)
  const publishIds = ref<string[]>([])
  const publishLocale = ref<string | undefined>(undefined)
  const publishFailures = shallowRef<EntryFailure[]>([])
  const publishDone = ref(0)
  const publishFacts = shallowRef<SelectionFacts | null>(null)
  const publishVersions = ref<Record<string, number | null>>({})
  const publishUpdatedAt = (id: string): number | null => publishVersions.value[id] ?? null

  watch(publishOpen, (isOpen) => {
    const n = publishDone.value
    if (isOpen || n === 0) return
    publishDone.value = 0
    deps.toast.success(doneText(t, publishVerb.value, n))
  })

  const publishLive = ref(true)
  const publishVerb = computed((): BulkVerb =>
    step.value === null
      ? { kind: publishLive.value ? 'publish' : 'unpublish' }
      : { kind: 'step', label: step.value.label },
  )

  const startRoute = computed(() =>
    step.value === null ? def.value?.bulk?.[publishLive.value ? 'publish' : 'unpublish'] : step.value.transition.bulk,
  )

  const publishNames = ref<Record<string, string | undefined>>({})
  const publishName = (id: string): string | undefined => publishNames.value[id]

  const leftOut = computed(() =>
    bulk.leftOut.value.map((id) => ({
      id,
      name: deletion.deleteNameOf(id) ?? publishName(id) ?? t('common.untitled'),
    })),
  )

  const withdraws = computed(() => (step.value === null ? !publishLive.value : step.value.offLive === true))
  const statesGoing = computed(() => (withdraws.value ? publishIds.value.map((id) => stateOf(id)) : []))
  const offline = computed(
    () => statesGoing.value.filter((state) => state !== undefined && state === workflow.value?.live).length,
  )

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
    const chosenCount = publishFacts.value?.chosen ?? 0
    const form = (n: number) => (chosenCount === 1 ? 'single' : pluralRule(lang.value, n))
    const staying = [...counts]
      .sort(([a], [b]) => Number(b === target) - Number(a === target))
      .map(([state, n]) => {
        const params = { n: formatCount(n, lang.value), state: label(state) }
        if (chosen === null)
          return publishLive.value
            ? t(`list.alreadyPublished_${form(n)}`, params)
            : t(`list.alreadyWithdrawn_${form(n)}`, params)
        return state === target
          ? t(`list.stepAlready_${form(n)}`, params)
          : t(`list.stepElsewhere_${form(n)}`, { ...params, action: chosen.label, from })
      })
    return [
      ...staying,
      ...(hidden > 0
        ? [
            t(`list.notPublic_${pluralRule(lang.value, hidden)}`, {
              n: formatCount(hidden, lang.value),
              state: label(target),
            }),
          ]
        : []),
      ...(unknown > 0
        ? [
            t(
              publishIds.value.length === 1
                ? 'list.stateUnknown_single'
                : `list.stateUnknown_${pluralRule(lang.value, unknown)}`,
              { n: formatCount(unknown, lang.value) },
            ),
          ]
        : []),
    ]
  })

  async function runSetStatus(
    ids: string[],
    live: boolean,
    locale: string | undefined,
    inDialog: boolean,
    comment = '',
  ): Promise<EachReport<unknown> | null> {
    const current = workflow.value
    if (!current) return null
    const chosen = step.value
    const r = await runAction(bulkSetStatus, {
      deps,
      collection: collection.value,
      ids,
      workflow: current,
      live,
      confirmed: true,
      inline: inDialog,
      locale,
      names,
      updatedAtOf: inDialog ? publishUpdatedAt : updatedAtOf,
      ...(open ? { open } : {}),
      ops,
      refresh: refetch,
      ...(chosen === null ? {} : { transition: chosen.transition, action: chosen.label, comment }),
    })
    toastUnexpected(deps, r)
    return r.ok ? (r.result ?? null) : null
  }

  function openDialog(chosen: readonly string[], changeable: readonly string[], locale: string | undefined) {
    const ids = bulk.admit(startRoute.value, changeable, updatedAtOf, mostInTab())
    publishIds.value = ids
    publishVersions.value = Object.fromEntries(ids.map((id) => [id, updatedAtOf(id)]))
    publishNames.value = Object.fromEntries(changeable.map((id) => [id, names?.(id)]))
    publishLocale.value = locale
    publishFailures.value = []
    publishDone.value = 0
    publishFacts.value = {
      ...shownFacts(ids),
      chosen: chosen.length,
      copies: publishLive.value ? chosen.filter((id) => listed.copyOf?.(id) === true).length : undefined,
      inTab: bulk.staysInTab(startRoute.value, ids.length),
    }
    bulk.failure.value = null
    publishOpen.value = true
  }

  const allShown = (ids: readonly string[]): boolean => shownFacts(ids).elsewhere === 0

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
    if (chosen === undefined || !ids.length || locked.value) return
    const changeable = sortOut(ids, (state) => chosen.transition.from.includes(state))
    step.value = chosen
    publishLive.value = chosen.toLive
    if (ids.length === 1 && changeable.length === 1 && chosen.transition.comment === 'none' && allShown(ids)) {
      await runSetStatus(changeable, chosen.toLive, locale, false)
      return
    }
    openDialog(ids, changeable, locale)
  }

  async function setStatus(ids: string[], live: boolean, locale?: string) {
    const current = workflow.value
    if (!current || !ids.length || locked.value) return
    step.value = null
    publishLive.value = live
    const changeable = sortOut(ids, (state) => state !== (live ? current.live : current.draft))
    if (ids.length === 1 && changeable.length === 1 && allShown(ids)) {
      await runSetStatus(changeable, live, locale, false)
      return
    }
    openDialog(ids, changeable, locale)
  }

  async function startJob(ids: readonly string[], comment: string): Promise<boolean> {
    const locale = publishLocale.value
    const spoken = locale === undefined ? {} : { locale }
    const job = {
      route: startRoute.value,
      entries: ids.map((id) => ({ id, updatedAt: publishUpdatedAt(id) })),
      origin: bulkOriginOf(ids, publishName),
      ...(step.value === null ? { body: spoken } : { query: spoken, ...(comment ? { body: { comment } } : {}) }),
    }
    if (publishFailures.value.length > 0 || !bulk.asJob(job)) return false
    if (await bulk.start(job)) {
      publishOpen.value = false
      onStarted()
    }
    return true
  }

  async function confirmPublish(comment = '') {
    const refused = publishFailures.value.filter((failure) => !failure.triable)
    const ids = publishFailures.value.length
      ? publishFailures.value.filter((failure) => failure.triable).map((failure) => failure.id)
      : publishIds.value
    if (!ids.length || (await startJob(ids, comment))) return
    const report = await runSetStatus(ids, publishLive.value, publishLocale.value, true, comment)
    if (report === null) return
    publishDone.value += report.succeeded
    const failed = report.results
      .filter((item) => !item.ok)
      .map((item) => entryFailure(item, reasonOf(item, publishLocale.value)))
    if (!failed.length && !refused.length) {
      publishOpen.value = false
      return
    }
    publishFailures.value = publishIds.value.flatMap((id) =>
      [...refused, ...failed].filter((failure) => failure.id === id),
    )
  }

  return {
    busy: computed(() => busy.value || bulk.starting.value),
    error,
    errorTone,
    locked,
    lockedReason,
    startError: bulk.failure,
    leftOut,
    deleteOpen,
    ...deletion,
    steps,
    step,
    notes,
    offline,
    publishLive,
    publishVerb,
    askStep,
    setStatus,
    publishOpen,
    publishIds,
    publishLocale,
    publishFailures,
    publishDone,
    publishFacts,
    publishUpdatedAt,
    publishName,
    confirmPublish,
  }
}
