import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { Selection } from '@tiptap/pm/state'
import { boundaryCast } from '#kestrel/cast'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

const LIST = '<h2>Head</h2><ul><li><p>Point</p></li></ul>'

async function mountWith(modelValue: string) {
  document.elementFromPoint ??= () => null
  const wrapper = await mountSuspended(UiRichtext, { props: { modelValue, locale: 'de' }, attachTo: document.body })
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  return wrapper
}

function editorOf(wrapper: Awaited<ReturnType<typeof mountWith>>): Editor {
  return boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
}

function below(editor: Editor): MouseEvent {
  return new MouseEvent('mousedown', {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientY: editor.view.dom.getBoundingClientRect().bottom + 40,
  })
}

describe('ui/Richtext after the last block', () => {
  it('keeps the value and the content as they are when the field takes focus', async () => {
    const wrapper = await mountWith(LIST)
    editorOf(wrapper).commands.focus('end')
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.get('.ProseMirror').element.lastElementChild?.tagName).toBe('UL')
    wrapper.unmount()
  })

  it('adds no empty paragraph to the value with an edit inside the last list', async () => {
    const wrapper = await mountWith(LIST)
    editorOf(wrapper).chain().focus('end').insertContent('s').run()
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['<h2>Head</h2><ul><li><p>Points</p></li></ul>'])
    wrapper.unmount()
  })

  it('opens a paragraph on a press below the last list, without changing the value until text is typed', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    editor.view.dom.dispatchEvent(below(editor))
    expect(editor.view.dom.lastElementChild?.tagName).toBe('P')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    editor.commands.insertContent('after')
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([`${LIST}<p>after</p>`])
    wrapper.unmount()
  })

  it('takes an opened paragraph back when the field is left without typing', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    editor.view.dom.dispatchEvent(below(editor))
    editor.view.dom.dispatchEvent(new FocusEvent('blur'))
    expect(editor.view.dom.lastElementChild?.tagName).toBe('UL')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('adds nothing where the text already ends with a paragraph', async () => {
    const wrapper = await mountWith('<p>Hello</p>')
    const editor = editorOf(wrapper)
    editor.view.dom.dispatchEvent(below(editor))
    expect(editor.view.dom.children).toHaveLength(1)
    wrapper.unmount()
  })

  const press = (editor: Editor) => editor.view.dom.dispatchEvent(below(editor))
  const lastValue = (wrapper: Awaited<ReturnType<typeof mountWith>>) => wrapper.emitted('update:modelValue')?.at(-1)

  it('leaves no paragraph behind an edit made elsewhere after the press', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    editor.chain().setTextSelection(2).insertContent('x').run()
    await nextTick()
    expect(lastValue(wrapper)).toEqual(['<h2>Hxead</h2><ul><li><p>Point</p></li></ul>'])
    expect(editor.view.dom.lastElementChild?.tagName).toBe('UL')
    wrapper.unmount()
  })

  it('gives the value as it was once typed text is undone', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    editor.commands.insertContent('a')
    editor.commands.undo()
    await nextTick()
    expect(lastValue(wrapper)).toEqual([LIST])
    wrapper.unmount()
  })

  it('keeps a line that was typed into and emptied again, as the editor left it', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    editor.commands.insertContent('a')
    editor.commands.deleteRange({ from: editor.state.selection.from - 1, to: editor.state.selection.from })
    editor.commands.setTextSelection(2)
    await nextTick()
    expect(lastValue(wrapper)).toEqual([`${LIST}<p></p>`])
    wrapper.unmount()
  })

  it('takes the paragraph back when a heading above is formatted', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    editor.commands.setTextSelection(2)
    const { heading } = editor.schema.nodes
    if (!heading) throw new Error('no heading in the schema')
    editor.view.dispatch(editor.state.tr.setBlockType(2, 2, heading, { level: 3 }))
    await nextTick()
    expect(lastValue(wrapper)).toEqual(['<h3>Head</h3><ul><li><p>Point</p></li></ul>'])
    wrapper.unmount()
  })

  it('opens one paragraph for two presses and takes it back', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    press(editor)
    expect(editor.view.dom.querySelectorAll(':scope > p')).toHaveLength(1)
    editor.commands.setTextSelection(2)
    expect(editor.view.dom.lastElementChild?.tagName).toBe('UL')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('keeps an empty paragraph that was stored', async () => {
    const wrapper = await mountWith(`${LIST}<p></p>`)
    const editor = editorOf(wrapper)
    editor.chain().setTextSelection(2).insertContent('x').run()
    await nextTick()
    expect(lastValue(wrapper)).toEqual(['<h2>Hxead</h2><ul><li><p>Point</p></li></ul><p></p>'])
    wrapper.unmount()
  })

  it('forgets the opened paragraph also after the history was dropped by a save', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    await wrapper.setProps({ rebaseKey: 1 })
    editor.chain().setTextSelection(2).insertContent('x').run()
    await nextTick()
    expect(lastValue(wrapper)).toEqual(['<h2>Hxead</h2><ul><li><p>Point</p></li></ul>'])
    wrapper.unmount()
  })

  it('stores no empty paragraph after an edit, a press, undo and redo', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    editor.view.setProps({ handleScrollToSelection: () => true })
    editor.chain().setTextSelection(2).insertContent('x').run()
    press(editor)
    editor.commands.undo()
    editor.commands.redo()
    await nextTick()
    expect(lastValue(wrapper)).toEqual(['<h2>Hxead</h2><ul><li><p>Point</p></li></ul>'])
    wrapper.unmount()
  })

  it('keeps a rule pasted into the opened paragraph', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    press(editor)
    const { horizontalRule } = editor.schema.nodes
    if (!horizontalRule) throw new Error('no rule in the schema')
    editor.view.dispatch(editor.state.tr.replaceSelectionWith(horizontalRule.create()))
    await nextTick()
    expect(lastValue(wrapper)?.[0]).toContain('<hr>')
    wrapper.unmount()
  })

  const enter = (editor: Editor) => editor.commands.keyboardShortcut('Enter')
  const end = (editor: Editor) => editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  const typed: [string, string, (editor: Editor) => void, string][] = [
    [
      'one empty line at the end',
      '<p>Text</p>',
      (e) => {
        end(e)
        enter(e)
      },
      '<p>Text</p><p></p>',
    ],
    [
      'two empty lines at the end',
      '<p>Text</p>',
      (e) => {
        end(e)
        enter(e)
        enter(e)
      },
      '<p>Text</p><p></p><p></p>',
    ],
    [
      'an empty line between two paragraphs',
      '<p>A</p><p>B</p>',
      (e) => {
        e.commands.setTextSelection(2)
        enter(e)
      },
      '<p>A</p><p></p><p>B</p>',
    ],
    [
      'a list left with Enter twice',
      '<ul><li><p>Point</p></li></ul>',
      (e) => {
        e.commands.setTextSelection(e.state.doc.content.size - 3)
        enter(e)
        enter(e)
      },
      '<ul><li><p>Point</p></li></ul><p></p>',
    ],
    [
      'a press below the last block followed by Enter',
      LIST,
      (e) => {
        press(e)
        enter(e)
      },
      `${LIST}<p></p><p></p>`,
    ],
  ]

  it.each(typed)('keeps %s through leaving, undo, redo and save', async (_name, start, type, stored) => {
    const wrapper = await mountWith(start)
    const editor = editorOf(wrapper)
    editor.view.setProps({ handleScrollToSelection: () => true })
    type(editor)
    await nextTick()
    expect(lastValue(wrapper)).toEqual([stored])
    editor.commands.setTextSelection(1)
    editor.view.dom.dispatchEvent(new FocusEvent('blur'))
    expect(editor.getHTML()).toBe(stored)
    while (editor.can().undo()) editor.commands.undo()
    while (editor.can().redo()) editor.commands.redo()
    await nextTick()
    expect(lastValue(wrapper)).toEqual([stored])
    await wrapper.setProps({ rebaseKey: 1 })
    editor.view.dispatch(editor.state.tr.insertText('x', Selection.atStart(editor.state.doc).from))
    await nextTick()
    expect(lastValue(wrapper)).toEqual([stored.replace(/<(p|h2)>/, '<$1>x')])
    wrapper.unmount()
  })

  const key = (editor: Editor, name: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init })
    editor.view.dom.dispatchEvent(event)
    return event
  }
  const ends = [LIST, '<ul><li><p>Point</p></li></ul><h2>Head</h2>', '<p>a</p><blockquote><p>Point</p></blockquote>']

  it.each(['Backspace', 'Delete', 'Tab'].flatMap((name) => ends.map((end) => [name, end] as const)))(
    'only takes the opened paragraph away on %s after %s',
    async (name, stored) => {
      const wrapper = await mountWith(stored)
      const editor = editorOf(wrapper)
      editor.view.setProps({ handleScrollToSelection: () => true })
      press(editor)
      const event = key(editor, name)
      await nextTick()
      expect(editor.getHTML()).toBe(stored)
      expect(editor.state.selection.from).toBe(Selection.atEnd(editor.state.doc).from)
      expect(event.defaultPrevented).toBe(name !== 'Tab')
      expect(editor.can().undo()).toBe(false)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      wrapper.unmount()
    },
  )

  it('takes it away on a Backspace that only reaches the key handlers, as a touch keyboard sends it', async () => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    editor.view.setProps({ handleScrollToSelection: () => true })
    press(editor)
    editor.view.someProp('handleKeyDown', (handle) =>
      handle(editor.view, new KeyboardEvent('keydown', { key: 'Backspace' })),
    )
    await nextTick()
    expect(editor.getHTML()).toBe(LIST)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it('stores nothing when a command moves the untouched paragraph into the block before it', async () => {
    const stored = '<p>a</p><blockquote><p>Point</p></blockquote>'
    const wrapper = await mountWith(stored)
    const editor = editorOf(wrapper)
    editor.view.setProps({ handleScrollToSelection: () => true })
    press(editor)
    editor.commands.joinBackward()
    await nextTick()
    expect(editor.getHTML()).toBe(stored)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    wrapper.unmount()
  })

  it.each([
    ['toggleBulletList', '<h2>Head</h2><ul><li><p>Point</p></li><li><p></p></li></ul>'],
    ['toggleBlockquote', `${LIST}<blockquote><p></p></blockquote>`],
  ] as const)('stores the block the editor chose for it with %s', async (command, stored) => {
    const wrapper = await mountWith(LIST)
    const editor = editorOf(wrapper)
    editor.view.setProps({ handleScrollToSelection: () => true })
    press(editor)
    editor.commands[command]()
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([stored])
    wrapper.unmount()
  })
})
