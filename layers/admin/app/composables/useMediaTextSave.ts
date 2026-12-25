import { getCurrentScope, onScopeDispose, shallowRef } from 'vue'
import type { Document, MediaItem } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { runAction, type ActionResult } from '#kestrel-core/app/utils/actions'
import { lostVersion, setMediaMeta } from '../actions/media'
import { MAX_REBASES } from '../actions/steps/rebase'
import { toastUnexpected } from '../actions/steps/notify'
import type { ActionDeps, BusyPort, RefreshPort } from '../actions/types'
import { apiErrorDisplay } from '../utils/api-failure'
import { withFix } from '../utils/display-text'
import { metaOf, type MediaMetaBase, type MediaMetaLoaded, type MediaMetaSave } from '../utils/media-meta'
import { planRebase, type SaveConflict } from '../utils/save-conflict'

const TEXT_FIELDS = ['alt', 'title', 'description'] as const

type TextField = typeof TEXT_FIELDS[number]
type Texts = Partial<Record<TextField, string | null>>

/** Texts of a file that somebody else changed too, or a file that is gone, put to the person editing. */
export interface MediaTextQuestion {
  conflict: SaveConflict
  /** The texts as typed. */
  values: Record<string, unknown>
  /** Takes the names of the texts to store as typed, the others stay as stored; `null` goes on editing without storing anything. */
  answer: (mine: readonly string[] | null) => void
}

export interface MediaTextSave extends MediaMetaSave {
  id: string
  /** Another write of the same save that goes first. It is sent for the version the texts were read with, so it stores nothing while the texts are still in question, and raises the toast of an unexpected failure itself. */
  first?: (expectedUpdatedAt: number) => Promise<ActionResult<MediaItem>>
}

/** `saved`: `item` is the file as stored, `merged` says that changes of other texts were kept without a question. `open`: the person went on editing. `failed`: the ops port holds the error. */
export type MediaTextOutcome = { kind: 'saved', item: MediaItem | null, merged: boolean } | { kind: 'open' } | { kind: 'failed' }

export interface UseMediaTextSaveOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
}

const textOf = (texts: Texts, field: TextField): string => texts[field] ?? ''
const valuesOf = (texts: MediaMetaLoaded): Record<TextField, string> => ({ alt: textOf(texts, 'alt'), title: textOf(texts, 'title'), description: textOf(texts, 'description') })
const pick = <T>(from: Partial<Record<TextField, T>>, keep: (field: TextField) => boolean): Partial<Record<TextField, T>> =>
  Object.fromEntries(TEXT_FIELDS.filter((field) => from[field] !== undefined && keep(field)).map((field) => [field, from[field]]))

/**
 * Saves alternative text, title and description of a file for the version they were read with. When the file was stored
 * again since, the texts are read again: what only one side changed goes through, a text both sides changed is put
 * to the person editing through `question`.
 */
export function useMediaTextSave(opts: UseMediaTextSaveOptions) {
  const question = shallowRef<MediaTextQuestion | null>(null)

  function ask(conflict: SaveConflict, values: Texts): Promise<readonly string[] | null> {
    return new Promise((resolve) => {
      question.value = { conflict, values, answer: (mine) => { question.value = null; resolve(mine) } }
    })
  }
  if (getCurrentScope()) onScopeDispose(() => question.value?.answer(null))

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

  function fail(message: Parameters<NonNullable<BusyPort['setError']>>[0]): MediaTextOutcome {
    opts.ops.setError?.(message)
    return { kind: 'failed' }
  }

  async function save(input: MediaTextSave): Promise<MediaTextOutcome> {
    const { deps, ops, refresh } = opts
    const { t } = deps
    const { id, locale } = input
    let { first } = input
    let own: Texts = { ...input.fields }
    let base: MediaMetaBase = input.base
    let item: MediaItem | null = null
    let merged = false
    let rebases = 0

    for (;;) {
      const expectedUpdatedAt = base.updatedAt
      if (expectedUpdatedAt === null) return fail(withFix(t('mediaConflict.versionUnknown'), t('mediaConflict.versionUnknownFix')))
      const textsLeft = Object.keys(own).length > 0
      if (!first && !textsLeft) {
        await refresh()
        return { kind: 'saved', item, merged }
      }
      const result: ActionResult<MediaItem> = first
        ? await first(expectedUpdatedAt)
        : await runAction(setMediaMeta, { deps, id, locale, fields: own, expectedUpdatedAt, ...(input.origins === undefined ? {} : { origins: pick(input.origins, (field) => own[field] !== undefined) }), ops, refresh })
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
        return fail(apiErrorDisplay(t, e, t('media.metaSaveFailed')))
      }
      if (stored === null) {
        await ask({ kind: 'gone' }, own)
        await refresh()
        return fail(withFix(t('mediaConflict.gone'), t('mediaConflict.goneFix')))
      }
      const read = metaOf(stored)
      const now = valuesOf(read)
      const before = valuesOf(base)
      const plan = planRebase({ fieldKeys: TEXT_FIELDS, baseline: before, values: valuesOf({ ...base, ...own }), stored: now, blocksField: '', blockFields: {}, locale })
      let mine: readonly string[] = []
      if (plan.kind === 'overlap') {
        const answer = await ask({ ...plan, stored: { row: boundaryCast<Document>(stored, 'json'), values: now, updatedAt: stored.updatedAt } }, own)
        if (answer === null) {
          await refresh()
          return { kind: 'open' }
        }
        mine = answer
        merged = false
        rebases = 0
      } else {
        rebases += 1
        if (rebases > MAX_REBASES) return fail(withFix(t('mediaConflict.busy'), t('mediaConflict.busyFix')))
        merged ||= TEXT_FIELDS.some((field) => now[field] !== before[field])
      }
      own = pick(own, (field) => (field in plan.keep || mine.includes(field)) && textOf(own, field) !== now[field])
      base = read
      item = stored
    }
  }

  return { question, save }
}

export type MediaTextSaver = ReturnType<typeof useMediaTextSave>
