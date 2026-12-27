import { StarterKit } from '@tiptap/starter-kit'
import { Highlight } from '@tiptap/extension-highlight'
import { Subscript } from '@tiptap/extension-subscript'
import { Superscript } from '@tiptap/extension-superscript'
import { TextAlign } from '@tiptap/extension-text-align'
import { Extension } from '@tiptap/vue-3'
import type { Extensions } from '@tiptap/vue-3'
import type { RichtextFormat } from '#kestrel-core/app/types/kestrel'
import { RICHTEXT_LINK_SCHEME } from '#kestrel-core/app/utils/richtext-links'
import { isAllowedLinkHref } from './richtext/link-url'
import { WriteAfterLastBlock } from './richtext/after-last-block'
import { RichtextSpanClass, RichtextBlockClass } from './richtext-preserve-class'
import type { RichtextConfig } from './richtext-options'

const StoredOnlyTextAlign = TextAlign.extend({ addKeyboardShortcuts: () => ({}) })

const FormatsAsStored = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) => {
      if (extension.name === 'code') return extension.extend({ excludes: 'code' })
      return extension.name === 'orderedList' ? extension.extend({ addProseMirrorPlugins: () => [] }) : extension
    })
  },
})

const HistoryKeysStayInField = Extension.create({
  name: 'historyKeysStayInField',
  priority: 1,
  addKeyboardShortcuts: () => ({ 'Mod-z': () => true, 'Shift-Mod-z': () => true, 'Mod-y': () => true }),
})

/** The editor extensions for a field: exactly the headings and formats the config offers, plus stored alignment and class attributes. */
export function buildRichtextExtensions(config: RichtextConfig): Extensions {
  const on = (format: RichtextFormat) => config.formats.has(format)
  return [
    FormatsAsStored.configure({
      trailingNode: false,
      heading: config.headings.length ? { levels: [...config.headings] } : false,
      bold: on('bold') ? {} : false,
      italic: on('italic') ? {} : false,
      underline: on('underline') ? {} : false,
      strike: on('strike') ? {} : false,
      code: on('code') ? {} : false,
      bulletList: on('bulletList') ? {} : false,
      orderedList: on('orderedList') ? {} : false,
      listItem: on('bulletList') || on('orderedList') ? {} : false,
      listKeymap: on('bulletList') || on('orderedList') ? {} : false,
      blockquote: on('blockquote') ? {} : false,
      codeBlock: on('codeBlock') ? {} : false,
      horizontalRule: on('horizontalRule') ? {} : false,
      link: on('link')
        ? {
            openOnClick: false,
            protocols: [RICHTEXT_LINK_SCHEME],
            isAllowedUri: (url) => isAllowedLinkHref(url),
            HTMLAttributes: { target: null, rel: null },
          }
        : false,
    }),
    ...(on('highlight') ? [Highlight] : []),
    ...(on('subscript') ? [Subscript] : []),
    ...(on('superscript') ? [Superscript] : []),
    StoredOnlyTextAlign.configure({ types: ['heading', 'paragraph'] }),
    RichtextSpanClass,
    RichtextBlockClass,
    HistoryKeysStayInField,
    WriteAfterLastBlock,
  ]
}
