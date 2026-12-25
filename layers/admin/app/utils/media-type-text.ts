import type { Translate } from '../actions/types'
import { acceptLabel } from './media-accept'
import { typeLabel } from './library'

/**
 * The refusal of a file whose type the field does not accept, naming both in the words of the media library, followed by
 * the way out. `key` picks another wording for the place it is shown, which then stands alone.
 */
export function mediaTypeText(t: Translate, accept: readonly string[], contentType: string, key?: string): string {
  const cause = t(key ?? 'field.media.typeNotAccepted', { types: acceptLabel(t, accept), type: typeLabel({ filename: '', contentType }, t('media.typeFile')) })
  return key === undefined ? `${cause} ${t('field.media.typeNotAccepted.fix')}` : cause
}

/**
 * `problems` with the way out taken off each refusal of a file type, for a text that gives the way out once. `fix` is
 * that way out where every one of them is such a refusal; a problem without a cause is none.
 */
export function typeFixApart<P extends { cause?: string }>(t: Translate, problems: readonly P[]): { problems: P[], fix?: string } {
  const fix = t('field.media.typeNotAccepted.fix')
  const apart = problems.map((problem) => (problem.cause?.endsWith(` ${fix}`) ? { ...problem, cause: problem.cause.slice(0, -fix.length - 1) } : problem))
  return { problems: apart, ...(problems.length > 0 && apart.every((problem, at) => problem !== problems[at]) ? { fix } : {}) }
}
