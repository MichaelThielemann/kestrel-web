import { getCurrentScope, onScopeDispose } from 'vue'
import type { FramingRefit } from '@michaelthielemann/kestrel-images-default/refit'
import type { MediaItem } from '#kestrel-admin/types/api'
import { runAction } from '#kestrel-core/app/utils/actions'
import { failedRequest, lostVersion, setMediaFraming } from '../actions/media'
import { MAX_REBASES } from '../actions/steps/rebase'
import { FAILURE_TOAST_MS, toastUnexpected, unexpectedText } from '../actions/steps/notify'
import type { ActionDeps, BusyPort } from '../actions/types'
import { answeredMessage, apiErrorDisplay, failureDisplay, isAnsweredRefusal } from '../utils/api-failure'
import { fixOf, withFix, type DisplayText } from '../utils/display-text'
import { fitOwnCrops, framingDraftOf, pictureChanged, planFraming, sameFraming, takeStored, type FramingDraft } from '../utils/media-crop'
import { refitLines } from '../utils/media-refit'
import { seesServerDetail } from '../utils/reason-text'
import { readStoredMedia, useMediaQuestions, type MediaQuestion } from './useMediaQuestions'

/** The places of a framing that somebody else changed too, or a file that is gone, put to the person editing. */
export type MediaFramingQuestion = MediaQuestion<{
  /** The name of the file. */
  name: string
  conflict:
    | {
      kind: 'overlap'
      units: string[]
      mine: FramingDraft
      stored: FramingDraft
      item: MediaItem
      width: number
      height: number
      replaced: boolean
      refit: FramingRefit
    }
    | { kind: 'gone' }
}>

/** A framing to store, and the item it was made from, whose `framing.updatedAt` the write is for. */
export interface MediaFramingInput {
  base: MediaItem
  draft: FramingDraft
  /** The oriented dimensions the editor works with, for an original the server reported none of. */
  width: number
  height: number
}

/** `saved`: `item` is the file as stored, `written` says that a request stored something. `failed`: nothing is stored and the ops port says why; `base` and `draft` are where to go on from. */
export type MediaFramingOutcome =
  | { kind: 'saved', item: MediaItem, written: boolean }
  | { kind: 'failed', base: MediaItem, draft: FramingDraft }

/**
 * Stores focus and crops for the version they were read with. When the framing was stored again since, it is read
 * again: the focus and each ratio count on their own, what only one side changed goes through, and what both changed
 * is put to the person editing through `question`.
 */
export function useMediaFramingSave(opts: { deps: ActionDeps, ops: BusyPort }) {
  let left = false
  const { question, ask: put, dismissAll } = useMediaQuestions<Omit<MediaFramingQuestion, 'id' | 'answer'>>(() => left)
  const ask = (name: string, conflict: MediaFramingQuestion['conflict']) => put({ name, conflict })
  if (getCurrentScope()) onScopeDispose(() => {
    left = true
    dismissAll()
  })

  function tellLeft(message: DisplayText, tone: 'warning' | 'error' = 'warning'): void {
    const { toast } = opts.deps
    const push = tone === 'warning' ? toast.warning ?? toast.error : toast.error
    push(message, FAILURE_TOAST_MS)
  }

  function tellRefit(name: string, refit: FramingRefit): void {
    const { t, toast } = opts.deps
    const lines = refitLines(t, refit)
    if (lines.length) toast.warning?.(withFix({ message: t('mediaCrop.conflict.replaced', { name }), lines }, t('mediaReplace.refitFix')), FAILURE_TOAST_MS)
  }

  async function reconcile(input: MediaFramingInput, fresh: MediaItem): Promise<{ draft: FramingDraft, asked: boolean } | null> {
    const { base, draft } = input
    const before = framingDraftOf(base)
    const stored = framingDraftOf(fresh)
    const replaced = pictureChanged(base, fresh)
    const width = fresh.framing.width ?? input.width
    const height = fresh.framing.height ?? input.height
    const fit = (candidate: FramingDraft, against: FramingDraft) => (replaced ? fitOwnCrops(candidate, against, width, height) : { draft: candidate, refit: { limited: [], removed: [] } })
    const plan = planFraming(before, draft, stored, replaced)
    let merged = plan.merged
    if (plan.conflicts.length > 0) {
      const own = fit(draft, before)
      const mine = await ask(fresh.filename, { kind: 'overlap', units: plan.conflicts, mine: own.draft, stored, item: fresh, width, height, replaced, refit: own.refit })
      if (mine === null) return null
      merged = takeStored(merged, stored, plan.conflicts.filter((unit) => !mine.includes(unit)))
    }
    const fitted = fit(merged, stored)
    tellRefit(fresh.filename, fitted.refit)
    return { draft: fitted.draft, asked: plan.conflicts.length > 0 }
  }

  async function gone(input: MediaFramingInput): Promise<MediaFramingOutcome> {
    const { t } = opts.deps
    await ask(input.base.filename, { kind: 'gone' })
    if (left) tellLeft(withFix(t('mediaConflict.leftGone', { name: input.base.filename }), t('mediaConflict.leftGoneFix')))
    else opts.ops.setError?.(withFix(t('mediaConflict.gone'), t('mediaCrop.conflict.goneFix')), 'warning')
    return { kind: 'failed', base: input.base, draft: input.draft }
  }

  function refuse(refusal: 'open' | 'busy', input: MediaFramingInput): MediaFramingOutcome {
    const { t } = opts.deps
    if (left) tellLeft(withFix(t('mediaCrop.conflict.left', { name: input.base.filename }), t('mediaCrop.conflict.leftFix')))
    else opts.ops.setError?.(withFix(t(`mediaCrop.conflict.${refusal}`), t(`mediaCrop.conflict.${refusal}Fix`)), 'warning')
    return { kind: 'failed', base: input.base, draft: input.draft }
  }

  async function replacedSince(base: MediaItem): Promise<MediaItem | null> {
    const read = await readStoredMedia(opts.deps, base.id).catch(() => null)
    return read && pictureChanged(base, read) ? read : null
  }

  async function save(start: MediaFramingInput): Promise<MediaFramingOutcome> {
    const { deps, ops } = opts
    const { t } = deps
    let input = start
    let rebases = 0

    for (;;) {
      const { base, draft } = input
      const version = base.framing.updatedAt
      if (version === undefined) {
        ops.setError?.(withFix(t('mediaCrop.versionUnknown'), t(seesServerDetail() ? 'mediaCrop.versionUnknownFixManager' : 'mediaCrop.versionUnknownFix')), 'warning')
        return { kind: 'failed', base, draft }
      }
      const result = await runAction(setMediaFraming, { deps, id: base.id, framing: draft, expectedUpdatedAt: version ?? 0, ops })
      if (!left) toastUnexpected(deps, result)
      if (result.ok && result.result) return { kind: 'saved', item: result.result, written: true }
      const lost = lostVersion(result)
      const reshaped = lost === null && failedRequest(result)?.status === 400 ? await replacedSince(base) : null
      if (lost === null && reshaped === null) {
        if (left) {
          const lead = t('mediaCrop.conflict.leftFailed', { name: base.filename })
          const request = failedRequest(result)
          const text = request === undefined ? unexpectedText(t, result, lead) ?? lead : failureDisplay(t, answeredMessage(t, request, lead), request)
          tellLeft(withFix(text, fixOf(text) ?? t('mediaCrop.conflict.leftFix')), request !== undefined && isAnsweredRefusal(request) ? 'warning' : 'error')
        }
        return { kind: 'failed', base, draft }
      }

      let fresh: MediaItem | null
      try {
        fresh = reshaped ?? (lost === 'gone' ? null : await readStoredMedia(deps, base.id))
      } catch (e) {
        if (left) return refuse('open', input)
        ops.setError?.(apiErrorDisplay(t, e, t('mediaCrop.saveFailed')))
        return { kind: 'failed', base, draft }
      }
      ops.setError?.(null)
      if (fresh === null) return gone(input)
      const step = await reconcile(input, fresh)
      if (step === null) return refuse('open', input)
      input = { ...input, base: fresh, draft: step.draft }
      if (sameFraming(step.draft, framingDraftOf(fresh))) return { kind: 'saved', item: fresh, written: false }
      rebases = step.asked ? 0 : rebases + 1
      if (rebases > MAX_REBASES) return refuse('busy', input)
    }
  }

  return { question, save, reconcile, gone }
}
