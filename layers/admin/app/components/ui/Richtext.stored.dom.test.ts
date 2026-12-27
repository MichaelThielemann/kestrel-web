import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { RemovedText } from '../../utils/richtext/removed-texts'
import { NO_LOSS } from '../../utils/richtext/gone-content'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

const TABLE = '<p>Before</p><table><tbody><tr><td>Mon</td><td>9</td></tr></tbody></table>'
const AS_TEXT = '<p>Before</p><p>Mon | 9</p>'
const GONE: RemovedText = {
  place: 'text/text',
  pointer: '/text',
  block: null,
  name: 'text',
  before: '<p>Quay<img src="/a.png" alt="Harbour"></p>',
  after: '<p>Quay new</p>',
  loss: { ...NO_LOSS, pictures: [{ alt: 'Harbour' }] },
  keepsWords: true,
}

async function mountEditor(modelValue: string, props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue, locale: 'en', ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.emitted('words')).toBeDefined())
  await nextTick()
  const editor = () => boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  return {
    wrapper,
    editor,
    notice: () => wrapper.find('.ui-richtext__loss').text(),
    written: () => wrapper.emitted('update:modelValue')?.at(-1)?.[0],
  }
}

describe('ui/Richtext with stored content the editor cannot keep', () => {
  it('shows a table as rows of text, says so and writes nothing', async () => {
    const { wrapper, editor, notice } = await mountEditor(TABLE)
    expect(editor().getHTML()).toBe(AS_TEXT)
    expect(notice()).toContain('Removed when you change this text and save: 1\u00a0table.')
    expect(notice()).toContain('The words of the table stay, one row per paragraph.')
    editor().commands.focus(null, { scrollIntoView: false })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('opens content set from outside the same way', async () => {
    const { wrapper, editor, notice } = await mountEditor('<p>Plain</p>')
    expect(wrapper.find('.ui-richtext__loss').exists()).toBe(false)
    await wrapper.setProps({ modelValue: TABLE })
    expect(editor().getHTML()).toBe(AS_TEXT)
    expect(notice()).toContain('1\u00a0table')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('writes the stored text itself once the change is taken back', async () => {
    const { editor, notice, written } = await mountEditor(TABLE)
    editor().commands.insertContentAt(1, 'x')
    expect(written()).toBe('<p>xBefore</p><p>Mon | 9</p>')
    await vi.waitFor(() => expect(notice()).toContain('Removed when you save: 1\u00a0table.'))
    editor().commands.deleteRange({ from: 1, to: 2 })
    expect(written()).toBe(TABLE)
    await vi.waitFor(() => expect(notice()).toContain('Removed when you change this text and save'))
  })

  it('says of a text in a block or a row which change takes out what is not allowed, and that the next save does once that change was made', async () => {
    const scripted = '<p>Quay</p><script>open()</script>'
    const { wrapper, editor, notice } = await mountEditor(scripted, { held: { after: 'the blocks' } })
    expect(notice()).toContain('Removed when you change the blocks and save: 1\u00a0script.')
    await wrapper.setProps({ held: {} })
    expect(notice()).toContain('Removed when you save: 1\u00a0script.')
    expect(editor().getHTML()).toBe('<p>Quay</p>')
    await wrapper.setProps({ held: undefined })
    expect(notice()).toContain('Removed when you change this text and save: 1\u00a0script.')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('no longer says that the words stay once some of them are gone', async () => {
    const { editor, notice } = await mountEditor(TABLE)
    editor().commands.insertContentAt(1, 'x')
    await vi.waitFor(() => expect(notice()).toContain('Removed when you save'))
    expect(notice()).toContain('The words of the table stay')
    editor().commands.setContent('<p>Before</p>', { emitUpdate: true })
    await vi.waitFor(() => expect(notice()).not.toContain('The words of the table stay'))
    expect(notice()).toContain('Removed when you save: 1\u00a0table.')
  })

  it('keeps code inside bold words and links, and writes code over bold words without taking the bold', async () => {
    const html = '<p><strong><code>a</code></strong> <a href="/b"><code>b</code></a> <strong>cd</strong></p>'
    const { wrapper, editor } = await mountEditor(html)
    expect(wrapper.find('.ui-richtext__loss').exists()).toBe(false)
    editor().chain().setTextSelection({ from: 5, to: 7 }).toggleCode().run()
    expect(editor().isActive('bold')).toBe(true)
    expect(editor().getHTML()).toContain('<strong><code>cd</code></strong>')
    editor().chain().setTextSelection({ from: 5, to: 7 }).toggleCode().run()
    expect(editor().getHTML()).toBe(html)
  })

  it('keeps the cursor when the form hands back the stored text', async () => {
    const { wrapper, editor } = await mountEditor(TABLE)
    editor().commands.insertContentAt(1, 'x')
    await wrapper.setProps({ modelValue: '<p>xBefore</p><p>Mon | 9</p>' })
    editor().commands.deleteRange({ from: 1, to: 2 })
    editor().commands.setTextSelection(4)
    await wrapper.setProps({ modelValue: TABLE })
    expect(editor().state.selection.from).toBe(4)
  })

  it('says what a save removes when it opens a text that was changed before', async () => {
    const { editor, notice } = await mountEditor('<p>Quay new</p>', {
      removed: (value: string) => (value === '<p>Quay new</p>' ? GONE : undefined),
    })
    expect(notice()).toContain('Removed when you save: 1\u00a0image (“Harbour”).')
    editor().commands.insertContentAt(1, 'x')
    editor().commands.deleteRange({ from: 1, to: 2 })
    await vi.waitFor(() => expect(notice()).toContain('Removed when you save'))
  })

  it('speaks of what is not shown to someone who may only read', async () => {
    const { wrapper, notice } = await mountEditor(TABLE, { readonly: true })
    expect(notice()).toContain('Not shown here')
    expect(notice()).toContain('Stored: 1\u00a0table.')
    expect(wrapper.text()).not.toContain('save')
    expect(wrapper.get('.ui-richtext__loss').classes()).toContain('ui-alert--info')
  })
})
