import type { Ref } from 'vue'
import type { Document, EventRelayStatus } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { apiErrorCode, apiErrorDetails, toApiError } from '#kestrel-core/app/utils/api-error'
import type { ActionDeps } from '../actions/types'
import { compactText, type DisplayText } from '../utils/display-text'
import { apiErrorDisplay, errorIdOf, errorIdPart, isOutcomeUnknown, withOwnFix } from '../utils/api-failure'
import { withConsent, type AgreedParts, type DeletedParts } from '../utils/undeclared-consent'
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
  /** The status of the record the form was read from. */
  savedStatus: () => unknown
  /** Saves the form like the save button and tells whether it was stored, and what a yes before it covers. */
  save: () => Promise<{ ok: boolean; agreed?: AgreedParts }>
  /** Reads the entry again in place of what the form holds. */
  reload: () => Promise<void>
  /** Records what is delivered now, before the copy is applied. */
  applying: () => Promise<void>
  /** Reads the entry again after its copy was applied and follows the delivery its answer owes. */
  applied: (answer: Document & { _events?: EventRelayStatus }) => Promise<void>
  /** Reads the entry again, keeping what the form holds unsaved. */
  sync: () => Promise<void>
  /** Runs `work`, holding the form's saves until it is done. */
  hold: <T>(work: () => Promise<T>) => Promise<T>
  /** Asks before an apply deletes stored content of the published version. */
  agree: (parts: DeletedParts, again: boolean) => Promise<boolean>
  /** How many parts the apply may delete after `agreed`, the yes before the save it began with; undefined when it deletes others. */
  agreedNumber: (agreed: AgreedParts) => number | undefined
  warn: (message: DisplayText) => void
  /** Warns that the view could not be read again, with a way to reload the page, until a later read succeeds. */
  warnUnread: (message: DisplayText) => void
  /** Says that nothing was discarded and shows the sign-in notice. */
  signedOut: () => void
  /** Takes `entry` as the stored one in place of what the form holds, without reading it. */
  takeUnread: (entry: Document) => void
  /** Whether applying a copy needs a person other than those who saved into it. */
  fourEyes: () => boolean
  /** Whether the account does not see every field of the entry; an applied copy holds the others too. */
  partial: () => boolean
  pageChanged: (copy: WorkingCopyView, base: Record<string, unknown> | null | undefined) => Promise<void>
  /** Whether the stored entry is live and holds what `copy` holds. */
  published: (copy: WorkingCopyView) => Promise<boolean>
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
  const superseded = shallowRef<WorkingCopyView | null>(null)
  const applying = ref(false)
  const discarding = ref(false)
  const discardOpen = ref(false)
  const discardError = shallowRef<DisplayText>('')
  const blocked = ref<'sameActor' | null>(null)
  const rebasing = ref<number | null>(null)
  let unanswered: number | null = null
  const reads = new WeakMap<object, { page: Document; copy: WorkingCopyView | null }>()
  let page: Document | null = null
  let generation = 0
  const pageVersion = ref<number | null>(null)

  const enabled = computed(
    () => opts.mode.value === 'multi' && id !== 'new' && capabilities.hasVerb(collection, 'saveWorkingCopy'),
  )
  const live = computed(
    () => enabled.value && workflow.value !== undefined && opts.savedStatus() === workflow.value.live,
  )
  const pending = computed(() => copy.value !== null)
  const canApply = computed(
    () => enabled.value && live.value && pending.value && capabilities.hasVerb(collection, 'applyWorkingCopy'),
  )
  const noRight = computed(
    () => enabled.value && live.value && pending.value && !capabilities.hasVerb(collection, 'applyWorkingCopy'),
  )
  const canDiscard = computed(
    () => enabled.value && pending.value && capabilities.hasVerb(collection, 'discardWorkingCopy'),
  )
  watch(
    () => copy.value?.updatedAt,
    () => {
      blocked.value = null
    },
  )

  function statusOf(row: Document): unknown {
    const field = workflow.value?.field
    return field === undefined ? undefined : Reflect.get(row, field)
  }

  async function readCopy(background: boolean): Promise<WorkingCopyView | null> {
    try {
      const answer = await api<unknown>(capabilities.verbRoute(collection, 'workingCopy', { id }), {
        query: { locale: locale.value },
        ...(background ? { background } : {}),
      })
      return isCopyView(answer) ? answer : null
    } catch (e) {
      if (apiErrorCode(e) !== 'FORBIDDEN') throw e
      return null
    }
  }

  async function overlay(row: Document, background: boolean): Promise<Document> {
    const current = workflow.value
    if (!enabled.value || current === undefined) return row
    const read = await readCopy(background)
    const shown = read !== null && statusOf(row) === current.live ? overlayCopy(row, read, current.field) : row
    reads.set(shown, { page: row, copy: read })
    return shown
  }

  function commit(record: Document): void {
    const read = reads.get(record)
    page = read?.page ?? record
    pageVersion.value =
      read !== undefined && read.page !== record && typeof read.page.updatedAt === 'number' ? read.page.updatedAt : null
    if (read === undefined) return
    generation += 1
    copy.value = read.copy
  }

  async function readWithBase(): Promise<(WorkingCopyView & { base?: Record<string, unknown> | null }) | null> {
    const answer = await api<unknown>(capabilities.verbRoute(collection, 'workingCopy', { id }), {
      query: { locale: locale.value, base: true },
    })
    return isCopyView(answer) ? answer : null
  }

  async function written(answer: Document): Promise<void> {
    if (!enabled.value || reads.has(answer)) return
    if (Reflect.get(answer, '_workingCopy') === true) {
      superseded.value = copy.value
      return refreshCopy()
    }
    generation += 1
    copy.value = null
  }

  function drop(): Document | null {
    generation += 1
    copy.value = null
    if (page !== null) reads.set(page, { page, copy: null })
    return page
  }

  function moved(record: Document): boolean {
    const read = reads.get(record)
    return read !== undefined && read.page.updatedAt !== page?.updatedAt
  }

  async function refreshCopy(): Promise<void> {
    if (!enabled.value) return
    const started = ++generation
    const read = await readCopy(false)
    if (started === generation) copy.value = read
  }

  function writesCopy(dirtyKeys: readonly string[]): boolean {
    const field = workflow.value?.field
    return live.value && (field === undefined || !dirtyKeys.includes(field))
  }

  function adopt(saved: unknown): Document | null {
    if (!isCopyView(saved) || page === null || workflow.value === undefined) return null
    rebasing.value = null
    generation += 1
    copy.value = saved
    const shown = overlayCopy(page, saved, workflow.value.field)
    reads.set(shown, { page, copy: saved })
    return shown
  }

  async function apply(): Promise<boolean> {
    const current = copy.value
    if (!canApply.value || current === null || applying.value) return false
    applying.value = true
    let saved = current
    let agreed: AgreedParts | undefined
    try {
      if (opts.dirty()) {
        const done = await opts.save()
        if (!done.ok) return false
        agreed = done.agreed
      }
      if (copy.value === null) return false
      saved = copy.value
      return await opts.hold(async () => {
        await opts.applying()
        const done = await withConsent(
          (consent) =>
            api<Document & { _events?: EventRelayStatus }>(
              capabilities.verbRoute(collection, 'applyWorkingCopy', { id }),
              { query: { locale: locale.value, expectedUpdatedAt: saved.updatedAt, ...consent } },
            ).catch((e: unknown) => {
              if (isOutcomeUnknown(toApiError(e))) unanswered = saved.updatedAt
              throw e
            }),
          (parts, again) => opts.agree(parts, again || agreed !== undefined),
          agreed && opts.agreedNumber(agreed),
        )
        if (done === null) return false
        unanswered = null
        deps.toast.success(t(opts.partial() ? 'workingCopy.appliedPartial' : 'workingCopy.applied'))
        await opts.applied(done.answer)
        return true
      })
    } catch (e) {
      const details = apiErrorDetails(e)
      const refusal = applyRefusal({ code: apiErrorCode(e), details })
      if (refusal === 'sameActor') {
        blocked.value = 'sameActor'
        return false
      }
      if (refusal === null) throw e
      if (unanswered === saved.updatedAt && (await opts.published(saved).catch(() => false))) {
        unanswered = null
        try {
          await opts.sync()
        } catch {
          opts.warnUnread(unreadView(t('workingCopy.alreadyApplied')))
          return true
        }
        deps.toast.success(t('workingCopy.alreadyApplied'))
        return true
      }
      if (refusal === 'pageChanged') {
        try {
          await opts.pageChanged(saved, details?.base)
        } catch {
          opts.warnUnread(unreadView(t('workingCopy.applyPageChanged')))
        }
        return false
      }
      const gone = refusal === 'copyGone'
      const cause = t(gone ? 'workingCopy.applyCopyGone' : 'workingCopy.applyCopyChanged')
      try {
        await opts.sync()
      } catch {
        opts.warnUnread(unreadView(cause))
        return false
      }
      opts.warn(currentView(cause, t(gone ? 'workingCopy.applyCopyGone.fix' : 'workingCopy.applyCopyChanged.fix')))
      return false
    } finally {
      applying.value = false
    }
  }

  async function baseSnapshot(from: WorkingCopyView): Promise<Record<string, unknown> | null> {
    if (from.baseRevisionId === null || !capabilities.hasVerb(collection, 'revision')) return null
    try {
      const detail = await api<{ snapshot?: Record<string, unknown> | null }>(
        capabilities.verbRoute(collection, 'revision', { id, revisionId: from.baseRevisionId }),
        { query: { locale: locale.value } },
      )
      return detail.snapshot ?? null
    } catch (e) {
      if (['NOT_FOUND', 'FORBIDDEN'].includes(apiErrorCode(e) ?? '')) return null
      throw e
    }
  }

  async function discard(): Promise<void> {
    const current = copy.value
    if (!canDiscard.value || current === null || discarding.value) return
    discarding.value = true
    discardError.value = ''
    try {
      let outcome: 'discarded' | 'stale' | 'gone' = 'discarded'
      try {
        await api(capabilities.verbRoute(collection, 'discardWorkingCopy', { id }), {
          query: { locale: locale.value, expectedUpdatedAt: current.updatedAt },
        })
      } catch (e) {
        const code = apiErrorCode(e)
        if (code === 'UNAUTHENTICATED') {
          discardOpen.value = false
          opts.signedOut()
          return
        }
        if (code !== 'CONFLICT' && code !== 'NOT_FOUND') {
          discardError.value = discardFailure(e)
          return
        }
        outcome = code === 'CONFLICT' ? 'stale' : 'gone'
      }
      if (outcome === 'discarded') deps.toast.success(t('workingCopy.discarded'))
      const cause =
        outcome === 'discarded' ? null : t(outcome === 'stale' ? 'workingCopy.discardStale' : 'workingCopy.discardGone')
      if (cause !== null) superseded.value = copy.value
      try {
        await opts.reload()
      } catch {
        if (cause !== null) {
          opts.warnUnread(unreadView(cause))
          return
        }
        const entry = drop()
        if (entry !== null) opts.takeUnread(entry)
        return
      } finally {
        discardOpen.value = false
      }
      if (cause !== null)
        opts.warn(
          currentView(cause, t(outcome === 'stale' ? 'workingCopy.discardStale.fix' : 'workingCopy.applyCopyGone.fix')),
        )
    } finally {
      discarding.value = false
    }
  }

  function currentView(cause: string, fix: string): DisplayText {
    return { message: `${cause} ${t('workingCopy.viewCurrent')}`, fix }
  }

  function unreadView(cause: string): DisplayText {
    return { message: `${cause} ${t('workingCopy.viewUnread')}`, fix: t('workingCopy.viewUnread.fix') }
  }

  function discardFailure(e: unknown): DisplayText {
    const failure = toApiError(e)
    if (isOutcomeUnknown(failure)) {
      const id = errorIdPart(t, failure)
      return compactText({
        message: t('workingCopy.discardUnknown'),
        fix: t('workingCopy.discardUnknown.fix'),
        technical: id ? [id] : [],
      })
    }
    const shown = apiErrorDisplay(t, e, t('workingCopy.discardFailed'))
    if (failure.status === 403) return withOwnFix(shown, failure, t('workingCopy.discardFailedRight'))
    return withOwnFix(
      shown,
      failure,
      [t('workingCopy.discardFailedRetry'), ...(errorIdOf(failure) ? [t('editor.errorIdHint')] : [])].join(' '),
    )
  }

  const view = computed<WorkingCopyState>(() => ({
    pending: pending.value,
    savedAt: copy.value?.updatedAt ?? null,
    mine: copy.value?.mine ?? false,
    live: live.value,
    canApply: canApply.value,
    mayApply: capabilities.hasVerb(collection, 'applyWorkingCopy'),
    canDiscard: canDiscard.value,
    blocked: noRight.value
      ? 'noRight'
      : (blocked.value ?? (opts.fourEyes() && (copy.value?.mine ?? false) ? 'sameActor' : null)),
    applying: applying.value,
    discarding: discarding.value,
    discardError: discardError.value,
  }))

  return {
    enabled,
    copy,
    superseded,
    live,
    view,
    page: () => page,
    pageStamp: (record: Document) => reads.get(record)?.page.updatedAt,
    rebasing,
    baseSnapshot,
    holdsCopy: (record: Document) => reads.get(record)?.copy != null,
    readWithBase,
    commit,
    written,
    pageVersion,
    moved,
    startRebase: (from: WorkingCopyView) => {
      rebasing.value = from.updatedAt
    },
    endRebase: () => {
      rebasing.value = null
    },
    overlay,
    writesCopy,
    adopt,
    drop,
    apply,
    discard,
    discardOpen,
    askDiscard: () => {
      discardError.value = ''
      discardOpen.value = true
    },
  }
}
