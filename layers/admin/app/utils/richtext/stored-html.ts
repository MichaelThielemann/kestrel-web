import { selectorOf } from './editor-support'
import { sourceOf, withoutSourceBreaks } from './source-breaks'
import { separateRunOnBlocks, takeOut, unfoldTables } from './unfold'

/** How the editor reads stored HTML: every space counts. */
export const PARSE_STORED = { preserveWhitespace: true } as const

const UNFOLDED = /<(?:caption|dt|img|table)\b/i

/** Stored HTML as the editor opens it: its tables as rows of text, its pictures taken out and no word run together with the next. */
export function editableHtml(html: string): string {
  const read = withoutSourceBreaks(html)
  if (!UNFOLDED.test(read) || typeof DOMParser === 'undefined') return read
  const { body } = new DOMParser().parseFromString(read, 'text/html')
  takeOut(body, selectorOf('picture'))
  unfoldTables(body)
  separateRunOnBlocks(body)
  return sourceOf(body)
}
