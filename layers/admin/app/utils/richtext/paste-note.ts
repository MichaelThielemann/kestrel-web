import type { Translate } from '../../actions/types'
import type { DisplayText } from '../display-text'
import { CELL_SEPARATOR, type PasteLoss } from './pasted-html'

const RULE = 'richtext.horizontalRule'

/** What a paste lost, in the words of an editor: what is missing, what a table became, what lost its format, and where a picture belongs. */
export function pasteNote(t: Translate, loss: PasteLoss): DisplayText {
  const counted = (key: string, n: number): string[] => (n > 0 ? [t(`richtext.paste.${key}_${n === 1 ? 'one' : 'other'}`, { n, separator: CELL_SEPARATOR.trim() })] : [])
  const missing = [...counted('picture', loss.pictures), ...counted('embed', loss.embeds), ...counted('file', loss.files), ...(loss.formats.includes(RULE) ? [t(RULE)] : [])]
  const plain = loss.formats.filter((key) => key !== RULE).map((key) => t(key).replace(/ (?=\d)/, '\u00a0'))
  const lines = [
    ...(missing.length ? [t('richtext.paste.missing', { items: missing.join(', ') })] : []),
    ...counted('table', loss.tables),
    ...(plain.length ? [t('richtext.paste.plain', { formats: plain.join(', ') })] : []),
  ]
  const fix = loss.pictures > 0 ? { fix: t('richtext.paste.pictureFix') } : {}
  return lines.length === 1 ? { message: lines[0] ?? '', ...fix } : { message: '', lines, ...fix }
}
