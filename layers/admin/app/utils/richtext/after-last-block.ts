import { Extension, getHTMLFromFragment } from '@tiptap/vue-3'
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'

const openedAt = new PluginKey<number | null>('writeAfterLastBlock')

function holdsNothing(node: ProseMirrorNode): boolean {
  let nothing = node.textContent === ''
  node.descendants((child) => {
    if (child.isLeaf && !child.isText) nothing = false
  })
  return nothing
}

function openedEmpty(state: EditorState): { from: number, to: number } | null {
  const from = openedAt.getState(state)
  if (from === undefined || from === null) return null
  const node = state.doc.nodeAt(from)
  if (!node || from + node.nodeSize !== state.doc.content.size || !holdsNothing(node)) return null
  return { from, to: state.doc.content.size }
}

/** The HTML of the value: the document without the block a press opened, as long as that holds nothing. */
export function valueHtml(editor: { state: EditorState, isEmpty: boolean, getHTML: () => string }): string {
  const opened = openedEmpty(editor.state)
  if (opened) return getHTMLFromFragment(editor.state.doc.content.cut(0, opened.from), editor.state.schema)
  return editor.isEmpty ? '' : editor.getHTML()
}

/**
 * A press below a last block that is no paragraph opens a paragraph there to write in. It never reaches the value
 * while it holds nothing, and goes away when the cursor or the focus leaves it like that.
 */
export const WriteAfterLastBlock = Extension.create({
  name: 'writeAfterLastBlock',
  addProseMirrorPlugins() {
    const remove = (state: EditorState) => {
      const opened = openedEmpty(state)
      return opened && state.tr.delete(opened.from, opened.to).setMeta(openedAt, null).setMeta('preventUpdate', true).setMeta('addToHistory', false)
    }
    const open = (view: EditorView, event: MouseEvent): boolean => {
      const { doc, schema } = view.state
      const paragraph = schema.nodes.paragraph
      const last = view.dom.lastElementChild
      if (event.button !== 0 || !view.editable || !paragraph || !last || doc.lastChild?.type === paragraph) return false
      if (event.clientY <= last.getBoundingClientRect().bottom) return false
      const at = doc.content.size
      const tr = view.state.tr.insert(at, paragraph.create())
      tr.setSelection(TextSelection.create(tr.doc, at + 1)).setMeta(openedAt, at).setMeta('preventUpdate', true).setMeta('addToHistory', false)
      view.dispatch(tr)
      view.focus()
      event.preventDefault()
      return true
    }
    const close = (view: EditorView, event: FocusEvent): boolean => {
      const next = event.relatedTarget
      const staysInField = next instanceof Element && (view.dom.closest('.ui-richtext')?.contains(next) === true || next.closest('.admin-portal') !== null)
      const tr = staysInField ? null : remove(view.state)
      if (tr) view.dispatch(tr)
      return false
    }
    return [new Plugin<number | null>({
      key: openedAt,
      state: {
        init: () => null,
        apply(tr, at) {
          const set: unknown = tr.getMeta(openedAt)
          if (set === null || typeof set === 'number') return set
          if (at === null) return null
          const mapped = tr.mapping.mapResult(at, -1)
          return mapped.deleted ? null : mapped.pos
        },
      },
      appendTransaction(_transactions, _before, state) {
        const opened = openedEmpty(state)
        const { from, to } = state.selection
        if (!opened || (from > opened.from && to < opened.to)) return null
        return remove(state)
      },
      props: { handleDOMEvents: { mousedown: open, blur: close } },
    })]
  },
})
