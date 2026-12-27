import type { Ref } from 'vue'
import { preparePatterns } from './usePatternEngine'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { EditorExpose } from '../utils/editor-expose'
import { runTransition, scheduleTransition, unscheduleTransition } from '../actions/workflow'
import { toastFailureText, toastUnexpected } from '../actions/steps/notify'
import {
  blockedLocales,
  builtInVerb,
  scheduleBlock,
  stateLabel,
  transitionLabel,
  transitionViews,
  type ScheduleReason,
  type TransitionView,
  type WorkflowDialogRequest,
} from '../utils/workflow-transitions'
import { versionHiddenReason } from '../utils/api-failure'
import { useActionDeps } from './useActionDeps'
import { useAdminFormat } from './useAdminFormat'
import { useBlocks } from './useBlocks'
import { useToast } from './useToast'
import { useT } from './useT'
import { useWorkflowStatus } from './useWorkflowStatus'

export interface UseWorkflowControlsOptions {
  collection: Ref<AdminCollection | null>
  id: string
  locale: () => string
  editor: () => EditorExpose | null
}

type Outcome = 'done' | 'stale' | 'failed' | 'refused' | 'declined'

/** The workflow of the entry in the editor: the steps its state allows, running, planning and cancelling them. */
export function useWorkflowControls(opts: UseWorkflowControlsOptions) {
  const deps = useActionDeps()
  const toasts = useToast()
  const { t, lang } = useT()
  const { formatMoment } = useAdminFormat()
  const { blocks } = useBlocks()
  const state = useWorkflowStatus(opts.collection, opts.id, opts.locale)

  const active = computed(() => opts.collection.value?.transitions !== undefined)
  const running = ref<string | null>(null)
  const request = ref<WorkflowDialogRequest | null>(null)
  const blocked = shallowRef<ScheduleReason | null>(null)
  const pending = shallowRef<{ kind: 'run' | 'schedule'; name: string } | null>(null)
  const dialogBusy = ref(false)
  let failureToasts: number[] = []
  let unanswered: { step: string; from: string | undefined } | null = null

  async function settling<R>(work: () => Promise<R>, succeeded: (result: R) => boolean): Promise<R> {
    const shown = new Set(toasts.items.map((toast) => toast.id))
    const result = await work()
    if (succeeded(result)) {
      for (const id of failureToasts) toasts.dismiss(id)
      failureToasts = []
    } else {
      failureToasts = toasts.items
        .filter((toast) => !shown.has(toast.id) && toast.type !== 'success')
        .map((toast) => toast.id)
    }
    return result
  }
  const busy = computed(() => running.value !== null || (request.value !== null && dialogBusy.value))

  const savedState = computed(() => opts.editor()?.savedStatus || state.status.value?.state)
  const stateWord = computed(() =>
    opts.collection.value === null || !active.value || !savedState.value
      ? undefined
      : stateLabel(opts.collection.value, savedState.value, t, lang.value),
  )
  const views = computed<TransitionView[]>(() => {
    const collection = opts.collection.value
    if (collection === null || !active.value) return []
    const current = state.status.value?.state ?? opts.editor()?.savedStatus
    const steps = transitionViews(collection, current, state.status.value?.options ?? null, t, lang.value)
    if (collection.versionHidden !== true) return steps
    const reason = versionHiddenReason(t)
    return steps.map((view) => ({
      ...view,
      transition: { ...view.transition, schedule: undefined },
      available: false,
      reason,
    }))
  })

  const actionOf = (name: string): string =>
    opts.collection.value === null ? name : transitionLabel(opts.collection.value, name, t, lang.value)

  const schedules = computed(() =>
    (state.status.value?.schedules ?? []).filter((schedule) =>
      opts.collection.value?.transitions?.some((transition) => transition.name === schedule.transition),
    ),
  )
  const canCancel = (name: string): boolean =>
    opts.collection.value?.transitions?.find((transition) => transition.name === name)?.unschedule !== undefined

  const transitionOf = (name: string) =>
    opts.collection.value?.transitions?.find((transition) => transition.name === name)

  async function refresh(): Promise<void> {
    await Promise.all([opts.editor()?.sync(), state.reload()])
  }

  async function execute(name: string, comment: string, withoutInput = false): Promise<Outcome> {
    const transition = transitionOf(name)
    const collection = opts.collection.value
    const editor = opts.editor()
    if (transition === undefined || collection === null || editor === null) return 'failed'
    const action = actionOf(name)
    running.value = name
    try {
      return await settling<Outcome>(
        async () => {
          const step = `${name}:${opts.locale()}`
          if (unanswered?.step === step) {
            await state.reload()
            if (state.status.value?.state === transition.to && unanswered.from !== transition.to) {
              unanswered = null
              if (editor.dirty) {
                toasts.warning(t('workflow.alreadyDoneUnsaved'))
                await editor.checkFreshness()
              } else {
                toasts.success(t('workflow.alreadyDone'))
                if (withoutInput) await editor.reload()
                await editor.sync()
              }
              return 'done'
            }
          }
          const from = unanswered?.step === step ? unanswered.from : (state.status.value?.state ?? editor.savedStatus)
          const saved =
            withoutInput || !editor.dirty
              ? 'saved'
              : await editor.saveBeforeStep(transition.to === collection.workflow?.live)
          if (saved === 'declined') return 'declined'
          if (saved === 'refused') {
            if (editor.leavesLive?.(transition.to) === true && request.value !== null) {
              request.value = { ...request.value, refused: editor.takeRefusal() }
              return 'refused'
            }
            toastFailureText(deps, t('workflow.saveFailedLead', { action }), {})
            return 'failed'
          }
          return editor.holdSaves<'done' | 'stale' | 'failed'>(async () => {
            let stale = false
            const missing = transition.to === collection.workflow?.live ? (editor.runningUploads?.() ?? []) : []
            await editor.snapshotDelivery()
            const result = await runAction(runTransition, {
              deps,
              collection: collection.name,
              id: opts.id,
              transition,
              action,
              locale: collection.translatable ? opts.locale() : undefined,
              expectedUpdatedAt: (withoutInput ? await editor.currentVersion() : null) ?? opts.editor()?.pageUpdatedAt,
              stateAfter: stateLabel(collection, transition.to, t, lang.value),
              comment,
              quiet: missing.length > 0,
              onUnanswered: () => {
                unanswered = { step, from }
              },
              onStale: () => {
                stale = true
                void editor.checkFreshness()
              },
            })
            toastUnexpected(deps, result)
            if (result.ok) {
              unanswered = null
              if (missing.length) editor.sayUploadsLeft?.(missing, { published: true })
              if (withoutInput) await editor.reload()
              await refresh()
              await editor.followDelivery(result.result ?? null)
              return 'done'
            }
            return stale ? 'stale' : 'failed'
          })
        },
        (outcome) => outcome === 'done' || outcome === 'refused' || outcome === 'declined',
      )
    } finally {
      running.value = null
    }
  }

  function ask(kind: 'run' | 'schedule', name: string): void {
    const transition = transitionOf(name)
    if (transition === undefined) return
    const editor = opts.editor()
    const leaving = kind === 'run' && editor?.leavesLive?.(transition.to) === true
    const savesToCopy = leaving && editor?.dirty === true
    const keepsCopy = leaving && editor?.workingCopy.pending === true
    const live = opts.collection.value?.workflow?.live
    const takesOffline =
      kind === 'run' &&
      live !== undefined &&
      transition.to !== live &&
      (state.status.value?.state ?? editor?.savedStatus) === live
    if (kind === 'run' && transition.comment === 'none' && !keepsCopy && !savesToCopy) {
      void execute(name, '')
      return
    }
    const existing = state.status.value?.schedules.find(
      (schedule) => schedule.transition === name && schedule.state === 'pending',
    )
    pending.value = { kind, name }
    blocked.value = null
    request.value = {
      ...(savesToCopy ? { savesToCopy } : {}),
      ...(keepsCopy ? { keepsCopy } : {}),
      ...(takesOffline ? { takesOffline } : {}),
      kind,
      action: actionOf(name),
      ...(opts.collection.value === null ? {} : builtInVerb(opts.collection.value, name)),
      comment: kind === 'run' ? transition.comment : 'none',
      ...(existing === undefined ? {} : { existingAt: existing.at }),
    }
    if (kind === 'schedule') void explainBlock(name, request.value)
  }

  const blockOf = (name: string) => state.status.value?.options.find((option) => option.transition === name)?.blocked

  function reasonFor(name: string, documents: Record<string, Record<string, unknown>>): ScheduleReason | null {
    const block = blockOf(name)
    const collection = opts.collection.value
    return !block || collection === null
      ? null
      : scheduleBlock(
          block,
          documents,
          { fields: collection.fields, blocks: blocks.value },
          lang.value,
          t,
          opts.locale(),
        )
  }

  async function storedEntries(name: string): Promise<Record<string, Record<string, unknown>>> {
    const block = blockOf(name)
    const collection = opts.collection.value
    const documents: Record<string, Record<string, unknown>> = {}
    const locales = block ? blockedLocales(block, opts.locale()) : []
    if (locales.length === 0 || collection === null || !deps.capabilities.hasVerb(collection.name, 'readAny'))
      return documents
    for (const locale of collection.translatable ? locales : ['']) {
      try {
        documents[locale] = await deps.api<Record<string, unknown>>(
          deps.capabilities.verbRoute(collection.name, 'readAny', { id: opts.id }),
          locale === '' ? undefined : { query: { locale } },
        )
      } catch {
        continue
      }
    }
    return documents
  }

  async function explainBlock(name: string, asked: WorkflowDialogRequest | null): Promise<void> {
    const preparing = preparePatterns(opts.collection.value?.fields ?? {}, blocks.value)
    if (preparing) await preparing
    blocked.value = reasonFor(name, {})
    await state.reload()
    if (request.value !== asked || state.failed.value) return
    const documents = await storedEntries(name)
    if (request.value === asked) blocked.value = reasonFor(name, documents)
  }

  function close(): void {
    request.value = null
    pending.value = null
    blocked.value = null
  }

  async function confirmRun(comment: string, withoutInput = false): Promise<void> {
    const current = pending.value
    if (current === null) return
    dialogBusy.value = true
    try {
      const outcome = await execute(current.name, comment, withoutInput)
      if (outcome === 'done' || outcome === 'stale' || outcome === 'declined') close()
    } finally {
      dialogBusy.value = false
    }
  }

  async function confirmSchedule(at: number): Promise<void> {
    const current = pending.value
    const collection = opts.collection.value
    const transition = current === null ? undefined : transitionOf(current.name)
    if (current === null || transition === undefined || collection === null) return
    dialogBusy.value = true
    try {
      const result = await settling(
        async () => {
          const run = await runAction(scheduleTransition, {
            deps,
            collection: collection.name,
            id: opts.id,
            transition,
            action: actionOf(current.name),
            locale: collection.translatable ? opts.locale() : undefined,
            at,
            when: formatMoment(at),
          })
          toastUnexpected(deps, run)
          return run
        },
        (run) => run.ok,
      )
      if (result.ok) {
        close()
        await state.reload()
      }
    } finally {
      dialogBusy.value = false
    }
  }

  async function cancelSchedule(name: string): Promise<void> {
    const transition = transitionOf(name)
    const collection = opts.collection.value
    if (transition === undefined || collection === null) return
    running.value = `schedule:${name}`
    try {
      await settling(
        async () => {
          const run = await runAction(unscheduleTransition, {
            deps,
            collection: collection.name,
            id: opts.id,
            transition,
            locale: collection.translatable ? opts.locale() : undefined,
          })
          toastUnexpected(deps, run)
          return run
        },
        (run) => run.ok,
      )
      await state.reload()
    } finally {
      running.value = null
    }
  }

  watch(
    () => opts.editor()?.pageUpdatedAt,
    (next, previous) => {
      if (previous != null && next != null && next !== previous) void state.reload()
    },
  )

  return {
    blocked,
    active,
    views,
    stateWord,
    schedules,
    request,
    busy,
    running,
    dialogBusy,
    savedState,
    status: state.status,
    statusFailure: state.failure,
    reload: state.reload,
    actionOf,
    canCancel,
    run: (name: string) => ask('run', name),
    schedule: (name: string) => ask('schedule', name),
    confirmRun,
    confirmSchedule,
    close,
    cancelSchedule,
  }
}
