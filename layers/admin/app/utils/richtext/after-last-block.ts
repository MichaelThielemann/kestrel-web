import { Extension } from '@tiptap/vue-3'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'

/**
 * A press below a last block that is no paragraph opens a paragraph there to write in. It is no edit of the value
 * until something is typed, and it goes away again when the field is left without that.
 */
export const WriteAfterLastBlock = Extension.create({
  name: 'writeAfterLastBlock',
  addProseMirrorPlugins() {
    let opened: ProseMirrorNode | null = null
    const open = (view: EditorView, event: MouseEvent): boolean => {
      const { doc, schema } = view.state
      const paragraph = schema.nodes.paragraph
      const last = view.dom.lastElementChild
      if (event.button !== 0 || !view.editable || !paragraph || !last || doc.lastChild?.type === paragraph) return false
      if (event.clientY <= last.getBoundingClientRect().bottom) return false
      const tr = view.state.tr.insert(doc.content.size, paragraph.create())
      tr.setSelection(TextSelection.create(tr.doc, doc.content.size + 1)).setMeta('preventUpdate', true).setMeta('addToHistory', false)
      view.dispatch(tr)
      opened = view.state.doc
      view.focus()
      event.preventDefault()
      return true
    }
    const close = (view: EditorView, event: FocusEvent): boolean => {
      const { doc, tr } = view.state
      const next = event.relatedTarget
      const staysInField = next instanceof Element && (view.dom.closest('.ui-richtext')?.contains(next) === true || next.closest('.admin-portal') !== null)
      if (doc !== opened || staysInField || !doc.lastChild) return false
      opened = null
      view.dispatch(tr.delete(doc.content.size - doc.lastChild.nodeSize, doc.content.size).setMeta('preventUpdate', true).setMeta('addToHistory', false))
      return false
    }
    return [new Plugin({ props: { handleDOMEvents: { mousedown: open, blur: close } } })]
  },
})
