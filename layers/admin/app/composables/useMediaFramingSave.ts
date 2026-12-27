import { getCurrentScope, onScopeDispose } from 'vue'
import type { FramingRefit } from '@michaelthielemann/kestrel-images-default/refit'
import type { MediaItem } from '#kestrel-admin/types/api'
import { runAction } from '#kestrel-core/app/utils/actions'
import { failedRequest, lostVersion, setMediaFraming } from '../actions/media'
import { MAX_REBASES } from '../actions/steps/rebase'
import { FAILURE_TOAST_MS, toastUnexpected, unexpectedText } from '../actions/steps/notify'
import type { ActionDeps, BusyPort } from '../actions/types'
import {
  answeredMessage,
  apiErrorDisplay,
  failureDisplay,
  isAnsweredRefusal,
  isOutcomeUnknown,
  isUnexpectedServerError,
  outcomeWords,
} from '../utils/api-failure'
import { withReferral } from '../utils/server-error'
import { fixOf, withFix, type DisplayText } from '../utils/display-text'
import {
  BROWSER_IMAGE_TYPES,
  fitOwnCrops,
  framingDraftOf,
  hasOwnCrops,
  pictureChanged,
  planFraming,
  sameFraming,
  takeStored,
  type FramingDraft,
} from '../utils/media-crop'
import { framingVersionUnknownText } from '../utils/media-meta'
import { refitLines } from '../utils/media-refit'
import { loadImageSize, originalSrc } from '../utils/media-src'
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
  { kind: 'saved'; item: MediaItem; written: boolean } | { kind: 'failed'; base: MediaItem; draft: FramingDraft }

/**
 * Stores focus and crops for the version they were read with. When the framing was stored again since, it is read
 * again: the focus and each ratio count on their own, what only one side changed goes through, and what both changed
 * is put to the person editing through `question`.
 */
export function useMediaFramingSave(opts: { deps: ActionDeps; ops: BusyPort }) {
  let left = false
  const { question, ask: put, dismissAll } = useMediaQuestions<Omit<MediaFramingQuestion, 'id' | 'answer'>>(() => left)
  const ask = (name: string, conflict: MediaFramingQuestion['conflict']) => put({ name, conflict })
  if (getCurrentScope())
    onScopeDispose(() => {
      left = true
      dismissAll()
    })

  function tellLeft(message: DisplayText, tone: 'warning' | 'error' = 'warning'): void {
    const { toast } = opts.deps
    const push = tone === 'warning' ? (toast.warning ?? toast.error) : toast.error
    push(message, FAILURE_TOAST_MS)
  }

  let unreported: { id: string; name: string; refit: FramingRefit } | null = null

  function noteRefit(item: MediaItem, refit: FramingRefit): void {
    if (refit.limited.length === 0 && refit.removed.length === 0) return
    const before = unreported?.id === item.id ? unreported.refit : { limited: [], removed: [] }
    unreported = {
      id: item.id,
      name: item.filename,
      refit: {
        limited: [...new Set([...before.limited, ...refit.limited])],
        removed: [...new Set([...before.removed, ...refit.removed])],
      },
    }
  }

  function forgetRefit(): void {
    unreported = null
  }

  function saved(item: MediaItem, written: boolean): MediaFramingOutcome {
    const { t, toast } = opts.deps
    if (unreported?.id === item.id)
      toast.warning?.(
        withFix(
          {
            message: t('mediaCrop.conflict.replaced', { name: unreported.name }),
            lines: refitLines(t, unreported.refit, 'mediaCrop.conflict'),
          },
          t('mediaReplace.refitFix'),
        ),
        FAILURE_TOAST_MS,
      )
    unreported = null
    return { kind: 'saved', item, written }
  }

  async function pictureSize(item: MediaItem): Promise<{ width: number; height: number } | null> {
    return import.meta.client && BROWSER_IMAGE_TYPES.has(item.contentType) ? loadImageSize(originalSrc(item)) : null
  }

  async function reconcile(
    input: MediaFramingInput,
    fresh: MediaItem,
  ): Promise<{ draft: FramingDraft; asked: boolean } | null> {
    const { base, draft } = input
    const before = framingDraftOf(base)
    const stored = framingDraftOf(fresh)
    const replaced = pictureChanged(base, fresh)
    const measured = replaced && hasOwnCrops(draft, before) ? await pictureSize(fresh) : null
    const width = measured?.width ?? fresh.framing.width ?? input.width
    const height = measured?.height ?? fresh.framing.height ?? input.height
    const fit = (candidate: FramingDraft, against: FramingDraft) =>
      replaced
        ? fitOwnCrops(candidate, against, width, height)
        : { draft: candidate, refit: { limited: [], removed: [] } }
    const plan = planFraming(before, draft, stored, replaced)
    let merged = plan.merged
    if (plan.conflicts.length > 0) {
      const own = fit(draft, before)
      const mine = await ask(fresh.filename, {
        kind: 'overlap',
        units: plan.conflicts,
        mine: own.draft,
        stored,
        item: fresh,
        width,
        height,
        replaced,
        refit: own.refit,
      })
      if (mine === null) return null
      merged = takeStored(
        merged,
        stored,
        plan.conflicts.filter((unit) => !mine.includes(unit)),
      )
    }
    const fitted = fit(merged, stored)
    noteRefit(fresh, fitted.refit)
    return { draft: fitted.draft, asked: plan.conflicts.length > 0 }
  }

  async function gone(input: MediaFramingInput): Promise<MediaFramingOutcome> {
    const { t } = opts.deps
    await ask(input.base.filename, { kind: 'gone' })
    if (left)
      tellLeft(withFix(t('mediaConflict.leftGone', { name: input.base.filename }), t('mediaConflict.leftGoneFix')))
    else opts.ops.setError?.(withFix(t('mediaConflict.gone'), t('mediaCrop.conflict.goneFix')), 'warning')
    return { kind: 'failed', base: input.base, draft: input.draft }
  }

  function refuse(refusal: 'open' | 'busy', input: MediaFramingInput): MediaFramingOutcome {
    const { t } = opts.deps
    if (left)
      tellLeft(withFix(t('mediaCrop.conflict.left', { name: input.base.filename }), t('mediaCrop.conflict.leftFix')))
    else
      opts.ops.setError?.(withFix(t(`mediaCrop.conflict.${refusal}`), t(`mediaCrop.conflict.${refusal}Fix`)), 'warning')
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
    let justRead = false

    function unreadable(e: unknown): MediaFramingOutcome {
      if (left) return refuse('open', input)
      ops.setError?.(apiErrorDisplay(t, e, t('mediaCrop.saveFailed')))
      return { kind: 'failed', base: input.base, draft: input.draft }
    }

    for (;;) {
      const { base, draft } = input
      const version = base.framing.updatedAt
      if (version === undefined) {
        ops.setError?.(framingVersionUnknownText(t), 'warning')
        return { kind: 'failed', base, draft }
      }

      let fresh: MediaItem | null = null
      if (version === null && !justRead && deps.capabilities.has('getMedia')) {
        try {
          const read = await readStoredMedia(deps, base.id)
          if (read === null) return gone(input)
          if (read.id === base.id && pictureChanged(base, read)) fresh = read
        } catch (e) {
          return unreadable(e)
        }
      }

      if (fresh === null) {
        const result = await runAction(setMediaFraming, {
          deps,
          id: base.id,
          framing: draft,
          expectedUpdatedAt: version ?? 0,
          ops,
        })
        if (!left) toastUnexpected(deps, result)
        if (result.ok && result.result) return saved(result.result, true)
        const lost = lostVersion(result)
        const reshaped = lost === null && failedRequest(result)?.status === 400 ? await replacedSince(base) : null
        if (lost === null && reshaped === null) {
          if (left) {
            const lead = t('mediaCrop.conflict.leftFailed', { name: base.filename })
            const request = failedRequest(result)
            const text =
              request === undefined
                ? (unexpectedText(t, result, lead) ?? lead)
                : failureDisplay(t, answeredMessage(t, request, lead), {
                    ...request,
                    outcome: outcomeWords(t, 'framingSave', { name: base.filename }),
                  })
            const own =
              request !== undefined && isUnexpectedServerError(request)
                ? withReferral(t, t('mediaCrop.conflict.leftFix'))
                : undefined
            tellLeft(
              withFix(
                text,
                own ??
                  (request?.reached === false && !isOutcomeUnknown(request) ? undefined : fixOf(text)) ??
                  t('mediaCrop.conflict.leftFix'),
              ),
              request !== undefined && isAnsweredRefusal(request) ? 'warning' : 'error',
            )
          }
          return { kind: 'failed', base, draft }
        }
        try {
          fresh = reshaped ?? (lost === 'gone' ? null : await readStoredMedia(deps, base.id))
        } catch (e) {
          return unreadable(e)
        }
        ops.setError?.(null)
        if (fresh === null) return gone(input)
      }

      const step = await reconcile(input, fresh)
      if (step === null) return refuse('open', input)
      input = { ...input, base: fresh, draft: step.draft }
      justRead = true
      if (sameFraming(step.draft, framingDraftOf(fresh))) return saved(fresh, false)
      rebases = step.asked ? 0 : rebases + 1
      if (rebases > MAX_REBASES) return refuse('busy', input)
    }
  }

  return { question, save, reconcile, gone, forgetRefit }
}
