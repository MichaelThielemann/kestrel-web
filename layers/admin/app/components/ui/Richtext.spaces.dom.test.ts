import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { Selection } from '@tiptap/pm/state'
import { boundaryCast } from '#kestrel/cast'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

const SPACED = '<p>  a  b   c </p><p>d</p>'
const PRETTY =
  '<h2>Head</h2>\n<ul>\n  <li>\n    <p>Point</p>\n  </li>\n</ul>\n<blockquote>\n  <p>Quote</p>\n</blockquote>\n'
const COMPACT = '<h2>Head</h2><ul><li><p>Point</p></li></ul><blockquote><p>Quote</p></blockquote>'

async function mountWith(modelValue: string) {
  document.elementFromPoint ??= () => null
  const wrapper = await mountSuspended(UiRichtext, { props: { modelValue, locale: 'de' }, attachTo: document.body })
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  return { wrapper, editor }
}

const typeAtEnd = (editor: Editor) =>
  editor.view.dispatch(editor.state.tr.insertText('!', editor.state.doc.content.size - 1))

describe('ui/Richtext spaces as typed', () => {
  it('keeps double, leading and trailing spaces when stored text is opened and edited elsewhere', async () => {
    const { wrapper, editor } = await mountWith(SPACED)
    typeAtEnd(editor)
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['<p>  a  b   c </p><p>d!</p>'])
    wrapper.unmount()
  })

  it('keeps them in a value that arrives later', async () => {
    const { wrapper, editor } = await mountWith('<p>old</p>')
    await wrapper.setProps({ modelValue: SPACED })
    typeAtEnd(editor)
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['<p>  a  b   c </p><p>d!</p>'])
    wrapper.unmount()
  })

  it('reads the line breaks and indentation between block tags as before', async () => {
    const compact = await mountWith(COMPACT)
    const expected = compact.editor.getHTML()
    compact.wrapper.unmount()
    const { wrapper, editor } = await mountWith(PRETTY)
    expect(editor.getHTML()).toBe(expected)
    await wrapper.setProps({ modelValue: '<p>x</p>' })
    await wrapper.setProps({ modelValue: PRETTY })
    expect(editor.getHTML()).toBe(expected)
    wrapper.unmount()
  })

  it.each([SPACED, PRETTY])('changes no value by being opened, focused and left', async (stored) => {
    const { wrapper, editor } = await mountWith(stored)
    editor.commands.setTextSelection(2)
    editor.view.dom.dispatchEvent(new FocusEvent('focus'))
    editor.view.dom.dispatchEvent(new FocusEvent('blur'))
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  const enter = (editor: Editor) => editor.commands.keyboardShortcut('Enter')
  const written: [string, (editor: Editor) => void, string][] = [
    ['one empty line', enter, '<p></p><p></p>'],
    [
      'two empty lines',
      (e) => {
        enter(e)
        enter(e)
      },
      '<p></p><p></p><p></p>',
    ],
    [
      'a single space',
      (e) => {
        e.view.dispatch(e.state.tr.insertText(' '))
      },
      '<p> </p>',
    ],
    [
      'a line break',
      (e) => {
        e.commands.keyboardShortcut('Shift-Enter')
      },
      '<p><br></p>',
    ],
  ]

  it.each(written)(
    'stores %s as typed, keeps it when reopened and is empty once it is deleted',
    async (_name, type, stored) => {
      const { wrapper, editor } = await mountWith('')
      editor.view.setProps({ handleScrollToSelection: () => true })
      type(editor)
      await nextTick()
      expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([stored])
      const reopened = await mountWith(stored)
      expect(reopened.editor.getHTML()).toBe(stored)
      reopened.wrapper.unmount()
      editor.commands.selectAll()
      editor.commands.deleteSelection()
      await nextTick()
      expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([''])
      wrapper.unmount()
    },
  )

  it.each(['<h2></h2>', '<ul><li><p></p></li></ul>'])('is empty with a single empty block, %s', async (stored) => {
    const { wrapper, editor } = await mountWith(stored)
    editor.view.dispatch(editor.state.tr.insertText('a', Selection.atStart(editor.state.doc).from))
    editor.view.dispatch(
      editor.state.tr.delete(Selection.atStart(editor.state.doc).from, Selection.atStart(editor.state.doc).from + 1),
    )
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([''])
    wrapper.unmount()
  })
})
