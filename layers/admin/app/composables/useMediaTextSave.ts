import { getCurrentScope, onScopeDispose } from 'vue'
import type { Document, MediaItem } from '#kestrel-admin/types/api'
import { useRouter } from '#imports'
import { boundaryCast } from '#kestrel/cast'
import { runAction, type ActionResult } from '#kestrel-core/app/utils/actions'
import { useLeftInputToast } from '#kestrel-admin/composables/useLeftInputToast'
import { readStoredMedia, useMediaQuestions, type MediaQuestion } from './useMediaQuestions'
import { failedRequest, lostVersion, setMediaMeta } from '../actions/media'
import { MAX_REBASES } from '../actions/steps/rebase'
import { toastUnexpected, unexpectedText } from '../actions/steps/notify'
import type { ActionDeps, BusyPort, RefreshPort } from '../actions/types'
import {
  answeredMessage,
  apiErrorDisplay,
  failureDisplay,
  isAnsweredRefusal,
  isOutcomeUnknown,
  isUnexpectedServerError,
  outcomeWords,
  withDetail,
} from '../utils/api-failure'
import { withReferral } from '../utils/server-error'
import { fixOf, withFix } from '../utils/display-text'
import {
  MEDIA_TEXTS,
  metaOf,
  versionUnknownText,
  type MediaInput,
  type MediaMetaBase,
  type MediaMetaLoaded,
  type MediaMetaSave,
} from '../utils/media-meta'
import { planRebase, type SaveConflict } from '../utils/save-conflict'

type TextField = (typeof MEDIA_TEXTS)[number]
type Texts = Partial<Record<TextField, string | null>>

/** Texts of a file that somebody else changed too, or a file that is gone, put to the person editing. */
export type MediaTextQuestion = MediaQuestion<{
  /** The name of the file. */
  name: string
  /** The language of the texts. */
  locale: string
  conflict: SaveConflict
  /** The texts as typed. */
  values: Record<string, unknown>
}>

/** A write of the name or the origin of a file, with the input it stores. `send` takes the version the file has to have and raises the toast of an unexpected failure itself. */
export interface MediaWrite {
  input: Pick<MediaInput, 'filename' | 'provenance'>
  send: (expectedUpdatedAt?: number, refresh?: RefreshPort) => Promise<ActionResult<MediaItem>>
}

export interface MediaTextSave extends MediaMetaSave {
  id: string
  /** The name of the file, for the question and for a message that outlasts the view. */
  name: string
  /** Another write of the same save that goes first. It is sent for the version the texts were read with, so a file changed before it stores nothing. */
  first?: MediaWrite
}

/** `saved`: `item` is the file as stored, `merged` says that changes of other texts were kept without a question. `failed`: the texts are not stored and the ops port says why. `gone`: the same for a file that no longer exists. Once the view is left, a toast that names the file says it instead of the ops port. */
export type MediaTextOutcome =
  { kind: 'saved'; item: MediaItem | null; merged: boolean } | { kind: 'failed' } | { kind: 'gone' }

export interface UseMediaTextSaveOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
}

const textOf = (texts: Texts, field: TextField): string => texts[field] ?? ''
const valuesOf = (texts: MediaMetaLoaded): Record<TextField, string> => ({
  alt: textOf(texts, 'alt'),
  title: textOf(texts, 'title'),
  description: textOf(texts, 'description'),
})
const pick = <T>(
  from: Partial<Record<TextField, T>>,
  keep: (field: TextField) => boolean,
): Partial<Record<TextField, T>> =>
  Object.fromEntries(
    MEDIA_TEXTS.filter((field) => from[field] !== undefined && keep(field)).map((field) => [field, from[field]]),
  )

type Refusal = 'open' | 'busy' | 'gone'
type FileOfTexts = Pick<MediaTextSave, 'name' | 'locale'>

const onlyTexts = (input: MediaInput): boolean => input.filename === undefined && input.provenance === undefined

/**
 * Saves alternative text, title and description of a file for the version they were read with. When the file was stored
 * again since, the texts are read again: what only one side changed goes through, a text both sides changed is put
 * to the person editing through `question`, one question after the other.
 */
export function useMediaTextSave(opts: UseMediaTextSaveOptions) {
  let left = false
  const leftInput = useLeftInputToast(opts.deps)
  const { question, ask: put, dismissAll } = useMediaQuestions<Omit<MediaTextQuestion, 'id' | 'answer'>>(() => left)
  const ask = (file: FileOfTexts, conflict: SaveConflict, values: Texts) =>
    put({ name: file.name, locale: file.locale, conflict, values })
  const router = useRouter()
  const view = router.currentRoute.value.matched.at(-1)
  const removeHooks = [
    router.beforeEach((to) => {
      left = to.matched.at(-1) !== view
    }),
    router.afterEach((_to, _from, failure) => {
      if (failure) left = false
    }),
    router.onError(() => {
      left = false
    }),
  ]
  if (getCurrentScope())
    onScopeDispose(() => {
      left = true
      for (const remove of removeHooks) remove()
      dismissAll()
    })

  async function reload(): Promise<void> {
    const { t, toast } = opts.deps
    try {
      await opts.refresh()
    } catch (e) {
      toast.error(apiErrorDisplay(t, e, t('media.loadError')))
    }
  }

  function refuse(refusal: Refusal, file: FileOfTexts, input: MediaInput): MediaTextOutcome {
    const { t } = opts.deps
    if (left) {
      const { name } = file
      const text =
        refusal === 'gone'
          ? withFix(t('mediaConflict.leftGone', { name }), t('mediaConflict.leftGoneFix'))
          : withFix(
              t(onlyTexts(input) ? 'mediaConflict.left' : 'mediaConflict.leftInputChanged', { name }),
              t('mediaConflict.leftFix'),
            )
      leftInput.tell(text, 'warning', input, file.locale)
    } else opts.ops.setError?.(withFix(t(`mediaConflict.${refusal}`), t(`mediaConflict.${refusal}Fix`)), 'warning')
    return { kind: refusal === 'gone' ? 'gone' : 'failed' }
  }

  async function gone(file: FileOfTexts, input: MediaInput): Promise<MediaTextOutcome> {
    await ask(file, { kind: 'gone' }, {})
    await reload()
    return refuse('gone', file, input)
  }

  function tellFailure(result: ActionResult, file: FileOfTexts, input: MediaInput): void {
    const { t } = opts.deps
    const lead = t(onlyTexts(input) ? 'mediaConflict.leftTexts' : 'mediaConflict.leftInput', { name: file.name })
    const request = failedRequest(result)
    const serverFailed =
      request !== undefined && request.reached !== false && request.status >= 500 && !isUnexpectedServerError(request)
    const text =
      request === undefined
        ? (unexpectedText(t, result, lead) ?? lead)
        : failureDisplay(
            t,
            answeredMessage(t, request, serverFailed ? withDetail(t, lead, t('mediaConflict.serverError')) : lead),
            { ...request, outcome: outcomeWords(t, 'textsSave', { name: file.name }) },
          )
    const own =
      request !== undefined && isUnexpectedServerError(request)
        ? withReferral(t, t('mediaConflict.leftFix'))
        : undefined
    leftInput.tell(
      withFix(
        text,
        own ??
          (request?.reached === false && !isOutcomeUnknown(request) ? undefined : fixOf(text)) ??
          t('mediaConflict.leftFix'),
      ),
      request !== undefined && isAnsweredRefusal(request) ? 'warning' : 'error',
      input,
      file.locale,
    )
  }

  async function settle(file: FileOfTexts, write: MediaWrite, result: ActionResult): Promise<MediaTextOutcome> {
    if (lostVersion(result) === 'gone') return gone(file, write.input)
    if (left) tellFailure(result, file, write.input)
    return { kind: 'failed' }
  }

  async function save(input: MediaTextSave): Promise<MediaTextOutcome> {
    const { deps, ops } = opts
    const { t } = deps
    const { id, locale } = input
    let { first } = input
    let own: Texts = { ...input.fields }
    let base: MediaMetaBase = input.base
    let item: MediaItem | null = null
    let merged = false
    let rebases = 0
    const unsaved = (): MediaInput => ({ ...first?.input, texts: own })

    for (;;) {
      const expectedUpdatedAt = base.updatedAt
      if (expectedUpdatedAt === null) {
        ops.setError?.(versionUnknownText(t), 'warning')
        return { kind: 'failed' }
      }
      const textsLeft = Object.keys(own).length > 0
      if (!first && !textsLeft) {
        await reload()
        return { kind: 'saved', item, merged }
      }
      const result: ActionResult<MediaItem> = first
        ? await first.send(expectedUpdatedAt, reload)
        : await runAction(setMediaMeta, {
            deps,
            id,
            locale,
            fields: own,
            expectedUpdatedAt,
            ...(input.origins === undefined
              ? {}
              : { origins: pick(input.origins, (field) => own[field] !== undefined) }),
            ops,
            refresh: reload,
          })
      if (!first && !left) toastUnexpected(deps, result)
      if (result.ok) {
        item = result.result ?? item
        if (!first || !textsLeft) return { kind: 'saved', item, merged }
        first = undefined
        base = { ...base, updatedAt: item?.updatedAt ?? null }
        continue
      }
      const lost = lostVersion(result)
      if (lost === null) {
        if (left) tellFailure(result, input, unsaved())
        return { kind: 'failed' }
      }

      let stored: MediaItem | null
      try {
        stored = lost === 'gone' ? null : await readStoredMedia(deps, id, { locale })
      } catch (e) {
        if (left) return refuse('open', input, unsaved())
        ops.setError?.(apiErrorDisplay(t, e, t('media.metaSaveFailed')))
        return { kind: 'failed' }
      }
      if (stored === null) return gone(input, unsaved())
      const read = metaOf(stored)
      const now = valuesOf(read)
      const before = valuesOf(base)
      const plan = planRebase({
        fieldKeys: MEDIA_TEXTS,
        baseline: before,
        values: valuesOf({ ...base, ...own }),
        stored: now,
        blocksField: '',
        blockFields: {},
        locale,
      })
      let mine: readonly string[] = []
      if (plan.kind === 'overlap') {
        const answer = await ask(
          input,
          {
            ...plan,
            stored: { row: boundaryCast<Document>(stored, 'json'), values: now, updatedAt: stored.updatedAt },
          },
          own,
        )
        if (answer === null) {
          await reload()
          return refuse('open', input, unsaved())
        }
        mine = answer
        merged = false
        rebases = 0
      } else {
        rebases += 1
        if (rebases > MAX_REBASES) return refuse('busy', input, unsaved())
        merged ||= MEDIA_TEXTS.some((field) => now[field] !== before[field])
      }
      own = pick(own, (field) => (field in plan.keep || mine.includes(field)) && textOf(own, field) !== now[field])
      base = read
      item = stored
    }
  }

  return { question, save, settle, isLeft: () => left }
}

export type MediaTextSaver = ReturnType<typeof useMediaTextSave>
