import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

async function mountEditor(content: string) {
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue: content, locale: 'en' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  return { wrapper, editor }
}

function press(editor: Editor, key: string, shiftKey = false): void {
  editor.view.dom.dispatchEvent(
    new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey, bubbles: true, cancelable: true }),
  )
}

describe('ui/Richtext history', () => {
  it('offers no undo or redo in the toolbar', async () => {
    const { wrapper } = await mountEditor('<p>x</p>')
    const labels = wrapper.findAll('.ui-rt-toolbar button').map((button) => button.attributes('aria-label'))
    expect(labels).not.toContain('Undo')
    expect(labels).not.toContain('Redo')
  })

  it('keeps a value set from outside out of the field history, and forgets what came before it', async () => {
    const { wrapper, editor } = await mountEditor('<p>Hello</p>')
    editor.chain().focus('end', { scrollIntoView: false }).insertContent(' there').run()
    await wrapper.setProps({ modelValue: '<p>Loaded</p>' })
    const writes = wrapper.emitted('update:modelValue')?.length ?? 0

    press(editor, 'z')
    press(editor, 'z')

    expect(editor.getHTML()).toBe('<p>Loaded</p>')
    expect(wrapper.emitted('update:modelValue')?.length ?? 0).toBe(writes)
  })

  it('forgets the field history when the form takes a new baseline', async () => {
    const { wrapper, editor } = await mountEditor('<p>Hello</p>')
    editor.chain().focus('end', { scrollIntoView: false }).insertContent(' there').run()
    await wrapper.setProps({ rebaseKey: 1 })

    press(editor, 'z')

    expect(editor.getHTML()).toBe('<p>Hello there</p>')
  })

  it('undoes typing with Ctrl+Z and keeps the caret where the change was', async () => {
    const { wrapper, editor } = await mountEditor('<p>Hello world</p>')
    editor.chain().focus(null, { scrollIntoView: false }).setTextSelection(6).run()
    editor.commands.insertContent(' brave')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['<p>Hello brave world</p>'])

    press(editor, 'z')

    expect(editor.getHTML()).toBe('<p>Hello world</p>')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['<p>Hello world</p>'])
    expect(editor.state.selection.from).toBe(6)

    press(editor, 'z', true)
    expect(editor.getHTML()).toBe('<p>Hello brave world</p>')
  })

  it('keeps the history keys inside the field when there is nothing to undo', async () => {
    const { editor } = await mountEditor('<p>Hello</p>')
    const events = ['z', 'y'].map(
      (key) => new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }),
    )
    for (const event of events) editor.view.dom.dispatchEvent(event)
    expect(events.map((event) => event.defaultPrevented)).toEqual([true, true])
    expect(editor.getHTML()).toBe('<p>Hello</p>')
  })
})
