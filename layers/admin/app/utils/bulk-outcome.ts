import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'

/**
 * What an action did to several entries, for the texts that report it: `trash` where a trash catches the deleted
 * entries, with the collection they come `from` where the page around the text does not tell it, `step` for a workflow
 * step under its own label. `move` into `folder` (empty for the top level) and `purge` are about files.
 */
export type BulkVerb = { kind: 'publish' | 'unpublish' | 'delete' | 'restore' } | { kind: 'trash', from?: string } | FilesVerb | { kind: 'step', label: string }

type FilesVerb = { kind: 'purge' } | { kind: 'move', folder: string }

type EntryKind = Exclude<BulkVerb['kind'], 'move' | 'purge'>

const OUTCOMES: Readonly<Record<EntryKind, CatalogKey>> = {
  publish: 'list.publishOutcome',
  unpublish: 'list.unpublishOutcome',
  trash: 'list.trashOutcome',
  delete: 'list.deleteOutcome',
  restore: 'list.restoreOutcome',
  step: 'list.stepOutcome',
}

const DONE: Readonly<Record<EntryKind, CatalogKey>> = {
  publish: 'list.publishDone',
  unpublish: 'list.unpublishDone',
  trash: 'list.trashDone',
  delete: 'list.deleteDone',
  restore: 'list.restoreDone',
  step: 'list.stepDone',
}

const action = (verb: BulkVerb): { action?: string } => (verb.kind === 'step' ? { action: verb.label } : {})

const LABELS: Readonly<Record<Exclude<BulkVerb['kind'], 'step'>, CatalogKey>> = {
  publish: 'list.bulkPublish',
  unpublish: 'list.bulkUnpublish',
  trash: 'list.bulkDelete',
  delete: 'list.bulkDelete',
  restore: 'trash.restore',
  move: 'bulkJob.files.move',
  purge: 'bulkJob.files.purge',
}

/** The name of an action as its button has it, without the folder of a move, for a text that quotes it. */
export const shortLabel = (t: Translate, verb: BulkVerb): string => (verb.kind === 'step' ? verb.label : t(LABELS[verb.kind]))

const folderName = (t: Translate, folder: string): string => (folder === '' ? t('media.topLevel') : folder)

/** The name of an action, as its button has it; that of a move names the folder. */
export const actionLabel = (t: Translate, verb: BulkVerb): string =>
  verb.kind === 'move' ? t('bulkJob.files.moveTo', { folder: folderName(t, verb.folder) }) : shortLabel(t, verb)

function filesText(t: Translate, verb: FilesVerb, n: number, failed = 0): string {
  const what = verb.kind === 'move' ? 'moved' : 'purged'
  return t(`bulkJob.files.${what}${failed > 0 ? 'Partly' : ''}_${n === 1 ? 'one' : 'other'}`, { n, failed, ...(verb.kind === 'move' ? { folder: folderName(t, verb.folder) } : {}) })
}

/** The title over the entries an action failed on. */
export const outcomeTitle = (t: Translate, verb: BulkVerb, counts: { failed: number, total: number }): string =>
  t('list.resultTitle', { action: actionLabel(t, verb), n: counts.failed, total: counts.total })

/** How many entries went through and how many failed; as `outcomeTitle` where none went through. */
export function outcomeText(t: Translate, verb: BulkVerb, counts: { done: number, failed: number }): string {
  if (counts.done === 0) return outcomeTitle(t, verb, { failed: counts.failed, total: counts.failed })
  if (verb.kind === 'move' || verb.kind === 'purge') return filesText(t, verb, counts.done, counts.failed)
  return t(OUTCOMES[verb.kind], { ...counts, ...action(verb) })
}

/** The success message of an action that went through on every one of `n` entries. */
export function doneText(t: Translate, verb: BulkVerb, n: number): string {
  if (verb.kind === 'move' || verb.kind === 'purge') return filesText(t, verb, n)
  if (verb.kind === 'trash' && verb.from !== undefined) return t(`bulkJob.trashedFrom_${n === 1 ? 'one' : 'other'}`, { n, collection: verb.from })
  return t(DONE[verb.kind], { n, ...action(verb) })
}

/** How far a run got that ended before it reached every entry; `open` are the entries it did not reach. */
export const partlyDone = (t: Translate, counts: { done: number, failed: number, open: number }): string =>
  t(counts.failed > 0 ? 'bulkJob.partlyFailed' : 'bulkJob.partly', counts)
