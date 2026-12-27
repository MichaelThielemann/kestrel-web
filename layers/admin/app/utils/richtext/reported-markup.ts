import type { Correction } from '#kestrel-core/app/types/api'
import type { Translate } from '../../actions/types'
import { selectorOf } from './editor-support'
import { NO_LOSS } from './gone-content'
import { counted, removedItems } from './stored-note'

/** Elements and attributes the server took out of a text, by their names. */
export type ReportedMarkup = NonNullable<Correction['markup']>['removed']

type Kind = 'picture' | 'format' | 'link' | 'anchor' | 'embed' | 'script' | 'other'

const EMBEDS: ReadonlySet<string> = new Set([...selectorOf('embed').split(', '), 'svg', 'math'])
const ELEMENTS: Readonly<Record<string, Kind>> = { script: 'script', style: 'format' }
const ATTRIBUTES: Readonly<Record<string, Kind>> = {
  'a href': 'link',
  'img src': 'picture',
  'ol reversed': 'format',
  'li value': 'format',
}
const FORMATS: Readonly<Record<string, string>> = {
  reversed: 'richtext.loss.format.reversed',
  value: 'richtext.loss.format.itemNumber',
}

function kindOf({ element, attribute }: ReportedMarkup[number]): Kind {
  if (attribute === undefined) return EMBEDS.has(element) ? 'embed' : (ELEMENTS[element] ?? 'other')
  if (attribute.startsWith('on')) return 'script'
  if (attribute === 'style') return 'format'
  return attribute === 'id' ? 'anchor' : (ATTRIBUTES[`${element} ${attribute}`] ?? 'other')
}

/** What the server says it took out of a text, in the words of `removedItems()`, without the addresses and words a report leaves out. */
export function reportedItems(t: Translate, removed: ReportedMarkup): string {
  const parts = (kind: Kind) => removed.filter((part) => kindOf(part) === kind)
  const some = (kind: Kind, key: string): string => {
    const n = parts(kind).reduce((sum, { count }) => sum + count, 0)
    return n === 0 ? '' : counted(t, key, n)
  }
  return [
    some('picture', 'pictureCount'),
    removedItems(t, {
      ...NO_LOSS,
      formats: parts('format').map(({ attribute = '' }) => FORMATS[attribute] ?? 'richtext.loss.format.look'),
    }),
    some('link', 'linkCount'),
    some('anchor', 'anchor'),
    some('embed', 'embedUnnamed'),
    some('script', 'script'),
    removedItems(t, {
      ...NO_LOSS,
      cleaned: parts('other').map(({ element, attribute }) => ({ kind: 'other', name: attribute ?? element })),
    }),
  ]
    .filter((items) => items !== '')
    .join(', ')
}
