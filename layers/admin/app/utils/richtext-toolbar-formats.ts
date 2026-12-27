import type { Editor } from '@tiptap/vue-3'
import type { RichtextFormat } from '#kestrel-core/app/types/kestrel'
import type { IconName } from './icons'

type Translate = (key: string, params?: Record<string, unknown>) => string

export interface ToolbarFormat {
  name: string
  label: string
  icon: IconName
  run: (e: Editor) => void
  active?: (e: Editor) => boolean
}

export interface ToolbarFormatItem extends ToolbarFormat {
  name: RichtextFormat
}

/** The formatting buttons of the rich text toolbar: inline marks, block formats and the clear action. */
export function richtextToolbarFormats(t: Translate): {
  marks: ToolbarFormatItem[]
  blocks: ToolbarFormatItem[]
  extra: ToolbarFormat[]
} {
  return {
    marks: [
      {
        name: 'bold',
        label: t('richtext.bold'),
        icon: 'bold',
        run: (e) => e.chain().focus().toggleBold().run(),
        active: (e) => e.isActive('bold'),
      },
      {
        name: 'italic',
        label: t('richtext.italic'),
        icon: 'italic',
        run: (e) => e.chain().focus().toggleItalic().run(),
        active: (e) => e.isActive('italic'),
      },
      {
        name: 'underline',
        label: t('richtext.underline'),
        icon: 'underline',
        run: (e) => e.chain().focus().toggleUnderline().run(),
        active: (e) => e.isActive('underline'),
      },
      {
        name: 'strike',
        label: t('richtext.strikethrough'),
        icon: 'strikethrough',
        run: (e) => e.chain().focus().toggleStrike().run(),
        active: (e) => e.isActive('strike'),
      },
      {
        name: 'code',
        label: t('richtext.inlineCode'),
        icon: 'code',
        run: (e) => e.chain().focus().toggleCode().run(),
        active: (e) => e.isActive('code'),
      },
      {
        name: 'highlight',
        label: t('richtext.highlight'),
        icon: 'highlighter',
        run: (e) => e.chain().focus().toggleHighlight().run(),
        active: (e) => e.isActive('highlight'),
      },
      {
        name: 'subscript',
        label: t('richtext.subscript'),
        icon: 'subscript',
        run: (e) => e.chain().focus().toggleSubscript().run(),
        active: (e) => e.isActive('subscript'),
      },
      {
        name: 'superscript',
        label: t('richtext.superscript'),
        icon: 'superscript',
        run: (e) => e.chain().focus().toggleSuperscript().run(),
        active: (e) => e.isActive('superscript'),
      },
    ],
    blocks: [
      {
        name: 'bulletList',
        label: t('richtext.bulletList'),
        icon: 'list',
        run: (e) => e.chain().focus().toggleBulletList().run(),
        active: (e) => e.isActive('bulletList'),
      },
      {
        name: 'orderedList',
        label: t('richtext.orderedList'),
        icon: 'list-ordered',
        run: (e) => e.chain().focus().toggleOrderedList().run(),
        active: (e) => e.isActive('orderedList'),
      },
      {
        name: 'blockquote',
        label: t('richtext.blockquote'),
        icon: 'quote',
        run: (e) => e.chain().focus().toggleBlockquote().run(),
        active: (e) => e.isActive('blockquote'),
      },
      {
        name: 'codeBlock',
        label: t('richtext.codeBlock'),
        icon: 'square-code',
        run: (e) => e.chain().focus().toggleCodeBlock().run(),
        active: (e) => e.isActive('codeBlock'),
      },
      {
        name: 'horizontalRule',
        label: t('richtext.horizontalRule'),
        icon: 'minus',
        run: (e) => e.chain().focus().setHorizontalRule().run(),
      },
    ],
    extra: [
      {
        name: 'clear',
        label: t('richtext.clearFormatting'),
        icon: 'eraser',
        run: (e) => e.chain().focus().unsetAllMarks().clearNodes().unsetTextAlign().run(),
      },
    ],
  }
}
