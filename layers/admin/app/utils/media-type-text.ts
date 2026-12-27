import type { Translate } from '../actions/types'
import { acceptLabel } from './media-accept'
import { typeLabel } from './library'
import { causeAndFix, validationParts } from './validation-text'

/**
 * The refusal of a file whose type the field does not accept, naming both in the words of the media library, followed by
 * the way out. `key` picks another wording for the place it is shown, which then stands alone.
 */
export function mediaTypeText(t: Translate, accept: readonly string[], contentType: string, key?: string): string {
  const cause = t(key ?? 'field.media.typeNotAccepted', {
    types: acceptLabel(t, accept),
    type: typeLabel({ filename: '', contentType }, t('media.typeFile')),
  })
  return key === undefined ? `${cause} ${t('field.media.typeNotAccepted.fix')}` : cause
}

/** `mediaTypeText` for a mark at the field, with the way out on a line of its own. */
export const mediaTypeFieldText = (t: Translate, accept: readonly string[], contentType: string): string =>
  causeAndFix(
    t,
    mediaTypeText(t, accept, contentType, 'field.media.typeNotAccepted'),
    t('field.media.typeNotAccepted.fix'),
  )

/**
 * `problems` with the way out taken off each cause that names one, for a text that gives the way out once. `fix` is that
 * way out where all of them share it; a problem without a cause has none.
 */
export function fixApart<P extends { cause?: string }>(
  t: Translate,
  problems: readonly P[],
): { problems: P[]; fix?: string } {
  const apart = problems.map((problem) => ({
    problem,
    parts: problem.cause === undefined ? undefined : validationParts(t, problem.cause),
  }))
  const fixes = new Set(apart.map(({ parts }) => parts?.fix))
  const [fix] = fixes
  return {
    problems: apart.map(({ problem, parts }) => (parts === undefined ? problem : { ...problem, cause: parts.cause })),
    ...(fixes.size === 1 && fix !== undefined ? { fix } : {}),
  }
}
