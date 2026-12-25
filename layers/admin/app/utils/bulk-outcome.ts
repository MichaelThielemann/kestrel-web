import type { Translate } from '../actions/types'
import type { CatalogKey } from '../i18n/define'

/** What an action did to several entries, for the texts that report it: `trash` where a trash catches the deleted entries, `step` for a workflow step under its own label. */
export type BulkVerb = { kind: 'publish' | 'unpublish' | 'trash' | 'delete' } | { kind: 'step', label: string }

const OUTCOMES: Readonly<Record<BulkVerb['kind'], CatalogKey>> = {
  publish: 'list.publishOutcome',
  unpublish: 'list.unpublishOutcome',
  trash: 'list.trashOutcome',
  delete: 'list.deleteOutcome',
  step: 'list.stepOutcome',
}

const DONE: Readonly<Record<BulkVerb['kind'], CatalogKey>> = {
  publish: 'list.publishDone',
  unpublish: 'list.unpublishDone',
  trash: 'list.trashDone',
  delete: 'list.deleteDone',
  step: 'list.stepDone',
}

const action = (verb: BulkVerb): { action?: string } => (verb.kind === 'step' ? { action: verb.label } : {})

/** The name of an action, as its button has it. */
export function actionLabel(t: Translate, verb: BulkVerb): string {
  if (verb.kind === 'step') return verb.label
  if (verb.kind === 'publish') return t('list.bulkPublish')
  return t(verb.kind === 'unpublish' ? 'list.bulkUnpublish' : 'list.bulkDelete')
}

/** The title over the entries an action failed on. */
export const outcomeTitle = (t: Translate, verb: BulkVerb, counts: { failed: number, total: number }): string =>
  t('list.resultTitle', { action: actionLabel(t, verb), n: counts.failed, total: counts.total })

/** How many entries went through and how many failed; as `outcomeTitle` where none went through. */
export const outcomeText = (t: Translate, verb: BulkVerb, counts: { done: number, failed: number }): string =>
  counts.done === 0 ? outcomeTitle(t, verb, { failed: counts.failed, total: counts.failed }) : t(OUTCOMES[verb.kind], { ...counts, ...action(verb) })

/** The success message of an action that went through on every one of `n` entries. */
export const doneText = (t: Translate, verb: BulkVerb, n: number): string => t(DONE[verb.kind], { n, ...action(verb) })

/** How far a run got that ended before it reached every entry; `open` are the entries it did not reach. */
export const partlyDone = (t: Translate, counts: { done: number, failed: number, open: number }): string =>
  t(counts.failed > 0 ? 'bulkJob.partlyFailed' : 'bulkJob.partly', counts)
