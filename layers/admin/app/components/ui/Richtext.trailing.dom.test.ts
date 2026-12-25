import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Editor } from '@tiptap/vue-3'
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
  return new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, clientY: editor.view.dom.getBoundingClientRect().bottom + 40 })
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
})
