import { Extension, getHTMLFromFragment } from '@tiptap/vue-3'
import { Plugin, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'

function isOpenedEmpty(node: ProseMirrorNode): boolean {
  return node.type.name === 'paragraph' && node.attrs.opened === true && node.content.size === 0
}

function openedEmpty(state: EditorState): { from: number; to: number } | null {
  const last = state.doc.lastChild
  if (!last || !isOpenedEmpty(last)) return null
  return { from: state.doc.content.size - last.nodeSize, to: state.doc.content.size }
}

function movedIn(state: EditorState): Transaction | null {
  let found: { from: number; to: number } | undefined
  state.doc.descendants((node, pos) => {
    if (!isOpenedEmpty(node)) return
    const at = state.doc.resolve(pos)
    if (at.depth > 0 && at.index() > 0) found = { from: pos, to: pos + node.nodeSize }
  })
  if (!found) return null
  const tr = state.tr.delete(found.from, found.to)
  return tr.setSelection(Selection.near(tr.doc.resolve(found.from), -1)).setMeta('preventUpdate', true)
}

function keepWritten(state: EditorState): Transaction | null {
  const tr = state.tr
  state.doc.descendants((node, pos, parent) => {
    if (node.attrs.opened !== true) return
    if (parent === state.doc && isOpenedEmpty(node) && pos + node.nodeSize === state.doc.content.size) return
    tr.setNodeAttribute(pos, 'opened', false)
  })
  return tr.docChanged ? tr.setMeta('preventUpdate', true) : null
}

function isBlank(node: ProseMirrorNode): boolean {
  if (node.isText || node.isLeaf || node.childCount > 1) return false
  const only = node.firstChild
  return !only || isBlank(only)
}

/**
 * The HTML of the value: the document as typed, without the block a press opened as long as that holds nothing. `''`
 * only for a document with no text, line break or other leaf and no block that has more than one child.
 */
export function valueHtml(editor: { state: EditorState }): string {
  const { doc, schema } = editor.state
  const opened = openedEmpty(editor.state)
  const written = opened ? doc.cut(0, opened.from) : doc
  return isBlank(written) ? '' : getHTMLFromFragment(written.content, schema)
}

/**
 * A press below a last block that is no paragraph opens a paragraph there to write in. As long as nothing was typed
 * into or after it, it never reaches the value and goes away when the cursor or the focus leaves it.
 */
export const WriteAfterLastBlock = Extension.create({
  name: 'writeAfterLastBlock',
  priority: 1000,
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: { opened: { default: false, rendered: false, keepOnSplit: false, parseHTML: () => false } },
      },
    ]
  },
  addProseMirrorPlugins() {
    const remove = (state: EditorState) => {
      const opened = openedEmpty(state)
      return (
        opened && state.tr.delete(opened.from, opened.to).setMeta('preventUpdate', true).setMeta('addToHistory', false)
      )
    }
    const open = (view: EditorView, event: MouseEvent): boolean => {
      const { doc, schema } = view.state
      const paragraph = schema.nodes.paragraph
      const last = view.dom.lastElementChild
      if (event.button !== 0 || !view.editable || !paragraph || !last || doc.lastChild?.type === paragraph) return false
      if (event.clientY <= last.getBoundingClientRect().bottom) return false
      const at = doc.content.size
      const tr = view.state.tr.insert(at, paragraph.create({ opened: true }))
      tr.setSelection(TextSelection.create(tr.doc, at + 1))
        .setMeta('preventUpdate', true)
        .setMeta('addToHistory', false)
      view.dispatch(tr)
      view.focus()
      event.preventDefault()
      return true
    }
    const close = (view: EditorView, event: FocusEvent): boolean => {
      const next = event.relatedTarget
      const staysInField =
        next instanceof Element &&
        (view.dom.closest('.ui-richtext')?.contains(next) === true || next.closest('.admin-portal') !== null)
      const tr = staysInField ? null : remove(view.state)
      if (tr) view.dispatch(tr)
      return false
    }
    const takeBack = (view: EditorView, event: KeyboardEvent): boolean => {
      if (event.key !== 'Backspace' && event.key !== 'Delete' && event.key !== 'Tab') return false
      const opened = openedEmpty(view.state)
      const tr = opened && view.state.selection.from > opened.from ? remove(view.state) : null
      if (!tr) return false
      view.dispatch(tr.setSelection(Selection.atEnd(tr.doc)))
      if (event.key !== 'Tab') event.preventDefault()
      return true
    }
    return [
      new Plugin({
        appendTransaction(transactions, _before, state) {
          if (transactions.some((tr) => tr.docChanged)) {
            const used = movedIn(state) ?? keepWritten(state)
            if (used) return used
          }
          const opened = openedEmpty(state)
          const { from, to } = state.selection
          if (!opened || (from > opened.from && to < opened.to)) return null
          return remove(state)
        },
        props: { handleKeyDown: takeBack, handleDOMEvents: { mousedown: open, keydown: takeBack, blur: close } },
      }),
    ]
  },
})
