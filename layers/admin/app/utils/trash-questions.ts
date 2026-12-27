import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import type { TrashRestoreOutcome } from '../actions/collectionTrash'
import type { RestoreAgreement } from './trash-omissions'

/** An entry of the trash to restore, with what the person agreed to for it. */
export interface TrashRequest {
  item: CollectionTrashItem
  agreed: RestoreAgreement
  /** The row of the document that came back before this translation of it. */
  parent?: string
}

/** What the person is asked about one entry: `outcome` is the refusal, and a yes sends `agreed`. */
export interface TrashQuestion extends TrashRequest {
  outcome: TrashRestoreOutcome
}

const isQuestion = ({ refusal }: Pick<TrashRestoreOutcome, 'refusal'>): boolean =>
  refusal === 'confirm' || refusal === 'omit'

const agreeing = (
  before: RestoreAgreement,
  { refusal, omit }: Pick<TrashRestoreOutcome, 'refusal' | 'omit'>,
): RestoreAgreement =>
  refusal === 'omit' ? { ...before, ...(omit === undefined ? {} : { omit }) } : { ...before, confirmed: true }

const translationOf = (item: CollectionTrashItem, id: string, locale: string): CollectionTrashItem => ({
  ...item,
  id,
  locale,
  kind: 'translation',
  fields: {},
  translations: [],
})

function joined(parent: TrashRestoreOutcome, part: TrashRestoreOutcome): TrashRestoreOutcome {
  const { gaps, unoffered, undeclared, replaced, live, offline, draftCauses, languagesLeft, missing } = part
  const { languagesLeft: _before, ...entry } = parent
  return {
    ...entry,
    ...(languagesLeft ? { languagesLeft } : {}),
    ...(missing ? { missing: [...(parent.missing ?? []), ...missing] } : {}),
    locales: [...parent.locales, ...part.locales],
    ...(gaps ? { gaps: [...(parent.gaps ?? []), ...gaps] } : {}),
    ...(unoffered ? { unoffered: [...(parent.unoffered ?? []), ...unoffered] } : {}),
    ...(undeclared ? { undeclared: [...(parent.undeclared ?? []), ...undeclared] } : {}),
    ...(replaced ? { replaced: [...(parent.replaced ?? []), ...replaced] } : {}),
    ...(live ? { live } : {}),
    ...(offline ? { offline } : {}),
    ...(draftCauses ? { draftCauses: [...new Set([...(parent.draftCauses ?? []), ...draftCauses])] } : {}),
  }
}

/**
 * What a run of restores leaves: the outcomes that are settled, after those `carried` from the runs before, and what the
 * person is asked next. A translation that followed its document and needs a consent is asked about on its own; until the
 * answer its document counts it as one that stayed.
 */
export function afterRestore(
  carried: readonly TrashRestoreOutcome[],
  requests: readonly TrashRequest[],
  outcomes: readonly TrashRestoreOutcome[],
): { settled: TrashRestoreOutcome[]; questions: TrashQuestion[] } {
  let settled = [...carried]
  const questions: TrashQuestion[] = []
  for (const outcome of outcomes) {
    const request = requests.find(({ item }) => item.id === outcome.id)
    if (request === undefined) continue
    const { item, agreed, parent } = request
    if (isQuestion(outcome)) {
      questions.push({ ...request, outcome, agreed: agreeing(agreed, outcome) })
      continue
    }
    if (parent !== undefined && outcome.restored)
      settled = settled.map((entry) => (entry.id === parent ? joined(entry, outcome) : entry))
    else settled.push(outcome)
    for (const kept of outcome.kept) {
      if (kept.refusal !== 'omit') continue
      const { id, locale, ...refused } = kept
      questions.push({
        item: translationOf(item, id, locale),
        parent: outcome.id,
        outcome: { ...refused, id, kind: 'translation', restored: false, locales: [], kept: [] },
        agreed: agreeing({ ...(agreed.confirmed ? { confirmed: true } : {}) }, kept),
      })
    }
  }
  return { settled, questions }
}

/** The questions of `open` that are asked now, those about parts that are lost before those about a page that is public again, so that no yes covers both. */
export function nextQuestions(open: readonly TrashQuestion[]): { asked: TrashQuestion[]; waiting: TrashQuestion[] } {
  const loses = ({ outcome }: TrashQuestion): boolean => outcome.refusal === 'omit'
  return open.some(loses)
    ? { asked: open.filter(loses), waiting: open.filter((question) => !loses(question)) }
    : { asked: [...open], waiting: [] }
}

/** `settled` once the person agreed to `questions`: a translation asked about does not count as one that stayed any more. */
export function agreedTo(
  settled: readonly TrashRestoreOutcome[],
  questions: readonly TrashQuestion[],
): TrashRestoreOutcome[] {
  const asked = new Set(questions.map(({ item }) => item.id))
  return settled.map((outcome) => ({ ...outcome, kept: outcome.kept.filter(({ id }) => !asked.has(id)) }))
}
