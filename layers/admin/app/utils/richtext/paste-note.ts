import type { Translate } from '../../actions/types'
import { joinTexts, partsOf, type DisplayText } from '../display-text'
import type { PasteLoss } from './pasted-html'
import { CELL_SEPARATOR } from './unfold'

/** What a paste lost, in the words of an editor: each loss with its cause and, for a picture, where it belongs instead. */
export function pasteNote(t: Translate, loss: PasteLoss): DisplayText {
  const counted = (key: string, n: number): string[] =>
    n > 0
      ? [
          t(`richtext.paste.${key}_${n === 1 ? 'one' : 'other'}`, {
            n,
            separator: CELL_SEPARATOR.replaceAll(' ', '\u00a0'),
          }),
        ]
      : []
  const missing = [
    ...counted('picture', loss.pictures),
    ...counted('embed', loss.embeds),
    ...counted('file', loss.files),
    ...counted('rule', loss.rules),
  ]
  const formats = loss.formats.map((key) => t(key).replace(/ (?=\d)/, '\u00a0')).join(', ')
  const [fix] = counted('picture.fix', loss.pictures)
  const texts: DisplayText[] = [
    ...(missing.length
      ? [{ message: t('richtext.paste.missing', { items: missing.join(', ') }), ...(fix === undefined ? {} : { fix }) }]
      : []),
    ...counted('table', loss.tables),
    ...(formats ? [t(`richtext.paste.plain_${loss.formats.length === 1 ? 'one' : 'other'}`, { formats })] : []),
    ...counted('link', loss.links),
    ...(loss.numbering.length
      ? [t('richtext.paste.numbering', { items: [...new Set(loss.numbering)].map((key) => t(key)).join(', ') })]
      : []),
  ]
  return texts.length === 1 ? joinTexts(texts) : { ...partsOf(joinTexts(texts)), blocks: texts.map(partsOf) }
}
