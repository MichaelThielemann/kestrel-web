import { getCurrentScope, onScopeDispose, shallowRef } from 'vue'
import type { Document, MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { runAction, type ActionResult } from '#kestrel-core/app/utils/actions'
import { lostVersion, setMediaMeta } from '../actions/media'
import { MAX_REBASES } from '../actions/steps/rebase'
import { FAILURE_TOAST_MS, toastUnexpected } from '../actions/steps/notify'
import type { ActionDeps, BusyPort, RefreshPort } from '../actions/types'
import { apiErrorDisplay } from '../utils/api-failure'
import { withFix } from '../utils/display-text'
import { metaOf, versionUnknownText, type MediaMetaBase, type MediaMetaLoaded, type MediaMetaSave } from '../utils/media-meta'
import { planRebase, type SaveConflict } from '../utils/save-conflict'

const TEXT_FIELDS = ['alt', 'title', 'description'] as const

type TextField = typeof TEXT_FIELDS[number]
type Texts = Partial<Record<TextField, string | null>>

/** Texts of a file that somebody else changed too, or a file that is gone, put to the person editing. */
export interface MediaTextQuestion {
  id: number
  /** The name of the file. */
  name: string
  /** The language of the texts. */
  locale: string
  conflict: SaveConflict
  /** The texts as typed. */
  values: Record<string, unknown>
  /** Takes the names of the texts to store as typed, the others stay as stored; `null` goes on editing without storing anything. */
  answer: (mine: readonly string[] | null) => void
}

export interface MediaTextSave extends MediaMetaSave {
  id: string
  /** The name of the file, for the question and for a message that outlasts the view. */
  name: string
  /** Another write of the same save that goes first. It is sent for the version the texts were read with, so a file changed before it stores nothing; it reads the library again through `refresh` and raises the toast of an unexpected failure itself. */
  first?: (expectedUpdatedAt: number, refresh: RefreshPort) => Promise<ActionResult<MediaItem>>
}

/** `saved`: `item` is the file as stored, `merged` says that changes of other texts were kept without a question. `failed`: the texts are not stored and the ops port says why. `gone`: the same for a file that no longer exists. Once the view is left, a toast that names the file says it instead of the ops port. */
export type MediaTextOutcome = { kind: 'saved', item: MediaItem | null, merged: boolean } | { kind: 'failed' } | { kind: 'gone' }

export interface UseMediaTextSaveOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
}

const textOf = (texts: Texts, field: TextField): string => texts[field] ?? ''
const valuesOf = (texts: MediaMetaLoaded): Record<TextField, string> => ({ alt: textOf(texts, 'alt'), title: textOf(texts, 'title'), description: textOf(texts, 'description') })
const pick = <T>(from: Partial<Record<TextField, T>>, keep: (field: TextField) => boolean): Partial<Record<TextField, T>> =>
  Object.fromEntries(TEXT_FIELDS.filter((field) => from[field] !== undefined && keep(field)).map((field) => [field, from[field]]))

type Refusal = 'open' | 'busy' | 'gone'

/**
 * Saves alternative text, title and description of a file for the version they were read with. When the file was stored
 * again since, the texts are read again: what only one side changed goes through, a text both sides changed is put
 * to the person editing through `question`, one question after the other.
 */
export function useMediaTextSave(opts: UseMediaTextSaveOptions) {
  const question = shallowRef<MediaTextQuestion | null>(null)
  const waiting: MediaTextQuestion[] = []
  let asked = 0
  let left = false

  function ask(file: Pick<MediaTextSave, 'name' | 'locale'>, conflict: SaveConflict, values: Texts): Promise<readonly string[] | null> {
    if (left) return Promise.resolve(null)
    return new Promise((resolve) => {
      const next: MediaTextQuestion = {
        id: ++asked, name: file.name, locale: file.locale, conflict, values,
        answer: (mine) => {
          if (question.value === next) question.value = waiting.shift() ?? null
          resolve(mine)
        },
      }
      if (question.value === null) question.value = next
      else waiting.push(next)
    })
  }
  if (getCurrentScope()) onScopeDispose(() => {
    left = true
    while (question.value) question.value.answer(null)
  })

  async function reload(): Promise<void> {
    const { t, toast } = opts.deps
    try {
      await opts.refresh()
    } catch (e) {
      toast.error(apiErrorDisplay(t, e, t('media.loadError')))
    }
  }

  async function readStored(id: string, locale: string): Promise<MediaItem | null> {
    const { api, capabilities } = opts.deps
    try {
      return await api<MediaItem>(capabilities.route('getMedia', { id }), { query: { locale } })
    } catch (e) {
      const err = toApiError(e)
      if (err.code === 'NOT_FOUND' && err.reached) return null
      throw e
    }
  }

  function refuse(refusal: Refusal, name: string): MediaTextOutcome {
    const { t, toast } = opts.deps
    if (left) {
      const key = refusal === 'gone' ? 'leftGone' : 'left'
      ;(toast.warning ?? toast.error)(withFix(t(`mediaConflict.${key}`, { name }), t(`mediaConflict.${key}Fix`)), FAILURE_TOAST_MS)
    } else opts.ops.setError?.(withFix(t(`mediaConflict.${refusal}`), t(`mediaConflict.${refusal}Fix`)), 'warning')
    return { kind: refusal === 'gone' ? 'gone' : 'failed' }
  }

  async function gone(file: Pick<MediaTextSave, 'name' | 'locale'>): Promise<MediaTextOutcome> {
    await ask(file, { kind: 'gone' }, {})
    await reload()
    return refuse('gone', file.name)
  }

  async function save(input: MediaTextSave): Promise<MediaTextOutcome> {
    const { deps, ops } = opts
    const { t } = deps
    const { id, name, locale } = input
    let { first } = input
    let own: Texts = { ...input.fields }
    let base: MediaMetaBase = input.base
    let item: MediaItem | null = null
    let merged = false
    let rebases = 0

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
        ? await first(expectedUpdatedAt, reload)
        : await runAction(setMediaMeta, { deps, id, locale, fields: own, expectedUpdatedAt, ...(input.origins === undefined ? {} : { origins: pick(input.origins, (field) => own[field] !== undefined) }), ops, refresh: reload })
      if (!first) toastUnexpected(deps, result)
      if (result.ok) {
        item = result.result ?? item
        if (!first || !textsLeft) return { kind: 'saved', item, merged }
        first = undefined
        base = { ...base, updatedAt: item?.updatedAt ?? null }
        continue
      }
      const lost = lostVersion(result)
      if (lost === null) return { kind: 'failed' }

      let stored: MediaItem | null
      try {
        stored = lost === 'gone' ? null : await readStored(id, locale)
      } catch (e) {
        if (left) return refuse('open', name)
        ops.setError?.(apiErrorDisplay(t, e, t('media.metaSaveFailed')))
        return { kind: 'failed' }
      }
      if (stored === null) return gone(input)
      const read = metaOf(stored)
      const now = valuesOf(read)
      const before = valuesOf(base)
      const plan = planRebase({ fieldKeys: TEXT_FIELDS, baseline: before, values: valuesOf({ ...base, ...own }), stored: now, blocksField: '', blockFields: {}, locale })
      let mine: readonly string[] = []
      if (plan.kind === 'overlap') {
        const answer = await ask(input, { ...plan, stored: { row: boundaryCast<Document>(stored, 'json'), values: now, updatedAt: stored.updatedAt } }, own)
        if (answer === null) {
          await reload()
          return refuse('open', name)
        }
        mine = answer
        merged = false
        rebases = 0
      } else {
        rebases += 1
        if (rebases > MAX_REBASES) return refuse('busy', name)
        merged ||= TEXT_FIELDS.some((field) => now[field] !== before[field])
      }
      own = pick(own, (field) => (field in plan.keep || mine.includes(field)) && textOf(own, field) !== now[field])
      base = read
      item = stored
    }
  }

  return { question, save, gone }
}

export type MediaTextSaver = ReturnType<typeof useMediaTextSave>
