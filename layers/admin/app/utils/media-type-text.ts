import type { Translate } from '../actions/types'
import { acceptLabel } from './media-accept'
import { typeLabel } from './library'

/** The refusal of a file whose type the field does not accept, naming both in the words of the media library. */
export function mediaTypeText(t: Translate, accept: readonly string[], contentType: string): string {
  return t('field.media.typeNotAccepted', { types: acceptLabel(t, accept), type: typeLabel({ filename: '', contentType }, t('media.typeFile')) })
}
