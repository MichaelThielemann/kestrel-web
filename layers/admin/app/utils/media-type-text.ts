import type { Translate } from '../actions/types'
import { acceptLabel } from './media-accept'
import { typeLabel } from './library'

/** The refusal of a file whose type the field does not accept, naming both in the words of the media library; `key` picks the wording for the place it is shown. */
export function mediaTypeText(t: Translate, accept: readonly string[], contentType: string, key = 'field.media.typeNotAccepted'): string {
  return t(key, { types: acceptLabel(t, accept), type: typeLabel({ filename: '', contentType }, t('media.typeFile')) })
}
