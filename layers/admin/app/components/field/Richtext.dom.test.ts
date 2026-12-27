import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { selectOptionLabels } from '../../utils/__fixtures__/select'
import FieldRichtext from './Richtext.vue'

async function mountField(field: FieldDef) {
  const wrapper = await mountSuspended(FieldRichtext, {
    props: { field, name: 'Body', locale: 'en', modelValue: '<p>x</p>', id: 'body' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  return wrapper
}

const blockOptions = (wrapper: Awaited<ReturnType<typeof mountField>>) =>
  selectOptionLabels(wrapper.get('.ui-rt-toolbar [role="combobox"]').element)
const labels = (wrapper: Awaited<ReturnType<typeof mountField>>) =>
  wrapper.findAll('.ui-rt-toolbar button:not([role="combobox"])').map((button) => button.attributes('aria-label'))

describe('field/Richtext options', () => {
  it('limits the editor to the headings and formats of the field', async () => {
    const wrapper = await mountField({ type: 'richtext', options: { headings: [2, 3], formats: ['bold', 'link'] } })
    expect(await blockOptions(wrapper)).toEqual(['Paragraph', 'Heading 2', 'Heading 3'])
    expect(labels(wrapper)).toEqual(['Bold', 'Link', 'Clear formatting', 'Internal link', 'Full screen'])
  })

  it('keeps the full editor for a field without options', async () => {
    const wrapper = await mountField({ type: 'richtext' })
    expect(await blockOptions(wrapper)).toHaveLength(7)
    expect(labels(wrapper)).toContain('Highlight')
  })
})

describe('field/Richtext notice about formatting the field does not allow', () => {
  it('is worked out again when the surrounding form takes a new baseline', async () => {
    const baselineGeneration = ref(0)
    const context = boundaryCast<EditorFormContext>({ baselineGeneration, blocksField: ref('') }, 'host')
    const wrapper = await mountSuspended(FieldRichtext, {
      props: {
        field: { type: 'richtext', options: { formats: [] } },
        name: 'Body',
        locale: 'en',
        modelValue: '<p><strong>x</strong></p>',
        id: 'body',
      },
      attachTo: document.body,
      global: { provide: { [editorFormContextKey as symbol]: context } },
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ui-richtext__loss').exists()).toBe(true))
    await wrapper.setProps({ modelValue: '<p>x</p>' })
    baselineGeneration.value += 1
    await vi.waitFor(() => expect(wrapper.find('.ui-richtext__loss').exists()).toBe(false))
  })
})

describe('field/Richtext word count', () => {
  it('shows the number of words in the counter of the label row and follows the text', async () => {
    const wrapper = await mountField({ type: 'richtext' })
    await vi.waitFor(() => expect(wrapper.get('.ui-field__counter').text()).toBe('1 word'))

    await wrapper.setProps({ modelValue: '<p>one two</p><p>three</p>' })
    await vi.waitFor(() => expect(wrapper.get('.ui-field__counter').text()).toBe('3 words'))
  })
})

describe('field/Richtext note about a paste', () => {
  it('describes the editor and is spoken with the name of the field', async () => {
    const wrapper = await mountField({ type: 'richtext' })
    const editor = wrapper.get('.ProseMirror')
    const event = new Event('paste', { bubbles: true, cancelable: true })
    const data: Record<string, string> = { 'text/html': '<img src="https://example.test/a.png">' }
    Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => data[type] ?? '', files: [] } })
    expect(wrapper.find('.ui-note-line').exists()).toBe(false)
    editor.element.dispatchEvent(event)
    await vi.waitFor(() =>
      expect(wrapper.get('.ui-note-line').text()).toContain('Not inserted: 1 image. Only text is possible.'),
    )
    expect(editor.attributes('aria-describedby')?.split(' ')).toContain('body-note')
    await vi.waitFor(() =>
      expect(wrapper.get('.ui-live-status').text()).toContain('Body: Not inserted: 1 image. Only text is possible.'),
    )
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
