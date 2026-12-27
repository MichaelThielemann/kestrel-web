import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'

/**
 * What an action did to several entries, for the texts that report it: `trash` where a trash catches the deleted
 * entries, with the collection they come `from` where the page around the text does not tell it, `restore` with the
 * collection they go back `to` and whether those with empty required fields are drafts there, `step` for a workflow step under its own label. `move` into `folder` (empty for the top
 * level) and `purge` are about files.
 */
export type BulkVerb =
  | { kind: 'publish' | 'unpublish' | 'delete' }
  | { kind: 'trash'; from?: string }
  | RestoreVerb
  | FilesVerb
  | { kind: 'step'; label: string }

type RestoreVerb = { kind: 'restore'; to: string; emptyAsDraft?: true }

type FilesVerb = { kind: 'purge' } | { kind: 'move'; folder: string }

type EntryKind = Exclude<BulkVerb['kind'], 'restore' | 'move' | 'purge'>

const OUTCOMES: Readonly<Record<EntryKind, CatalogKey>> = {
  publish: 'list.publishOutcome',
  unpublish: 'list.unpublishOutcome',
  trash: 'list.trashOutcome',
  delete: 'list.deleteOutcome',
  step: 'list.stepOutcome',
}

const DONE: Readonly<Record<EntryKind, CatalogKey>> = {
  publish: 'list.publishDone',
  unpublish: 'list.unpublishDone',
  trash: 'list.trashDone',
  delete: 'list.deleteDone',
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
export const shortLabel = (t: Translate, verb: BulkVerb): string =>
  verb.kind === 'step' ? verb.label : t(LABELS[verb.kind])

const folderName = (t: Translate, folder: string): string => (folder === '' ? t('media.topLevel') : folder)

/** The name of an action, as its button has it; that of a move names the folder. */
export const actionLabel = (t: Translate, verb: BulkVerb): string =>
  verb.kind === 'move' ? t('bulkJob.files.moveTo', { folder: folderName(t, verb.folder) }) : shortLabel(t, verb)

function filesText(t: Translate, verb: FilesVerb, n: number, failed: number): string {
  const what = verb.kind === 'move' ? 'moved' : 'purged'
  return t(`bulkJob.files.${what}${failed > 0 ? 'Partly' : ''}_${n === 1 ? 'one' : 'other'}`, {
    n,
    failed,
    ...(verb.kind === 'move' ? { folder: folderName(t, verb.folder) } : {}),
  })
}

function entriesText(t: Translate, restores: boolean, collection: string, n: number, failed: number): string {
  const what = restores ? 'restoredTo' : 'trashedFrom'
  return t(`bulkJob.${what}${failed > 0 ? 'Partly' : ''}_${n === 1 ? 'one' : 'other'}`, { n, failed, collection })
}

function settledText(t: Translate, verb: BulkVerb, done: number, failed: number): string {
  if (verb.kind === 'move' || verb.kind === 'purge') return filesText(t, verb, done, failed)
  if (verb.kind === 'restore') return entriesText(t, true, verb.to, done, failed)
  if (verb.kind === 'trash' && verb.from !== undefined) return entriesText(t, false, verb.from, done, failed)
  return failed > 0
    ? t(OUTCOMES[verb.kind], { done, failed, ...action(verb) })
    : t(DONE[verb.kind], { n: done, ...action(verb) })
}

/** The title over the entries an action failed on. */
export const outcomeTitle = (t: Translate, verb: BulkVerb, counts: { failed: number; total: number }): string =>
  t('list.resultTitle', { action: actionLabel(t, verb), n: counts.failed, total: counts.total })

/** The title over the entries an action did not do because the server was not ready for them. */
export const notRunTitle = (t: Translate, verb: BulkVerb, n: number): string =>
  t('list.notRunTitle', { action: actionLabel(t, verb), n })

/** How many entries went through and how many failed; as `outcomeTitle` where none went through. */
export const outcomeText = (
  t: Translate,
  verb: BulkVerb,
  { done, failed }: { done: number; failed: number },
): string => (done === 0 ? outcomeTitle(t, verb, { failed, total: failed }) : settledText(t, verb, done, failed))

/** The success message of an action that went through on every one of `n` entries. */
export const doneText = (t: Translate, verb: BulkVerb, n: number): string => settledText(t, verb, n, 0)

/** How far a run got that ended before it reached every entry; `open` are the entries it did not reach. */
export const partlyDone = (t: Translate, counts: { done: number; failed: number; open: number }): string =>
  t(counts.failed > 0 ? 'bulkJob.partlyFailed' : 'bulkJob.partly', counts)

/**
 * The title and the sentence over a run that left entries behind. An entry the server was not ready for counts neither
 * as done nor as failed; a run with no other kind of failure says that alone.
 */
export function runSummary(
  t: Translate,
  verb: BulkVerb,
  done: number,
  failures: readonly { notRun?: boolean }[],
): { title: string; text: string } {
  const notRun = failures.filter((failure) => failure.notRun === true).length
  const failed = failures.length - notRun
  if (failed === 0 && notRun > 0) {
    const said = notRunTitle(t, verb, notRun)
    return { title: said, text: said }
  }
  const text = outcomeText(t, verb, { done, failed })
  return {
    title: outcomeTitle(t, verb, { failed, total: done + failures.length }),
    text: notRun === 0 ? text : `${text}, ${t('list.notRunCount', { n: notRun })}`,
  }
}
