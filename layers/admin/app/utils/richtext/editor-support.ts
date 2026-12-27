type Support = 'kept' | 'wrapper' | 'picture' | 'embed' | 'table' | 'small' | 'definitionList' | 'caption'

type AttributeSupport = 'kept' | 'withElement' | 'anchor' | 'language' | 'direction' | 'look' | 'server'

const elements = (support: Support, names: string): Record<string, Support> =>
  Object.fromEntries(names.split(' ').map((name) => [name, support]))

/**
 * What the editor does with every element the server stores and with those only a paste brings: it keeps it, or drops it
 * and leaves its words. A `wrapper` has no look of its own to lose.
 */
export const EDITOR_ELEMENTS: Readonly<Record<string, Support>> = {
  ...elements('kept', 'p br hr h1 h2 h3 h4 h5 h6 blockquote pre code em strong b i u s sub sup mark ul ol li a span'),
  ...elements('wrapper', 'div figure'),
  ...elements('picture', 'img svg'),
  ...elements('embed', 'iframe video audio object embed canvas'),
  ...elements('table', 'table thead tbody tfoot tr th td caption'),
  ...elements('small', 'small'),
  ...elements('definitionList', 'dl dt dd'),
  ...elements('caption', 'figcaption'),
}

/**
 * What the editor does with every attribute the server stores: it keeps it, drops it with its element or drops it alone;
 * a `server` attribute is set by the server and means nothing here. `*` holds the attributes every element can have.
 */
export const EDITOR_ATTRIBUTES: Readonly<Record<string, Readonly<Record<string, AttributeSupport>>>> = {
  a: { href: 'kept', title: 'kept', target: 'kept', rel: 'kept', 'data-kestrel-broken': 'server' },
  img: {
    src: 'withElement',
    alt: 'withElement',
    title: 'withElement',
    width: 'withElement',
    height: 'withElement',
    loading: 'withElement',
  },
  th: { colspan: 'withElement', rowspan: 'withElement', scope: 'withElement' },
  td: { colspan: 'withElement', rowspan: 'withElement' },
  ol: { start: 'kept', type: 'kept' },
  '*': { id: 'anchor', class: 'look', lang: 'language', dir: 'direction' },
}

/** The selector of every element with this `support`. */
export const selectorOf = (support: Support): string =>
  Object.keys(EDITOR_ELEMENTS)
    .filter((name) => EDITOR_ELEMENTS[name] === support)
    .join(', ')

/** The i18n key of the format an element of the editor stands for. */
export const FORMAT_OF: Readonly<Record<string, string>> = {
  strong: 'richtext.bold',
  b: 'richtext.bold',
  em: 'richtext.italic',
  i: 'richtext.italic',
  u: 'richtext.underline',
  s: 'richtext.strikethrough',
  code: 'richtext.inlineCode',
  mark: 'richtext.highlight',
  sub: 'richtext.subscript',
  sup: 'richtext.superscript',
  a: 'richtext.link',
  ul: 'richtext.bulletList',
  ol: 'richtext.orderedList',
  blockquote: 'richtext.blockquote',
  pre: 'richtext.codeBlock',
  hr: 'richtext.horizontalRule',
  h1: 'richtext.heading1',
  h2: 'richtext.heading2',
  h3: 'richtext.heading3',
  h4: 'richtext.heading4',
  h5: 'richtext.heading5',
  h6: 'richtext.heading6',
}
