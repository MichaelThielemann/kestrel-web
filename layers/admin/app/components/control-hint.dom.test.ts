import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { nextTick, type Component } from 'vue'
import Text from './field/Text.vue'
import MediaAltField from './MediaAltField.vue'
import SeoFields from './SeoFields.vue'
import { en } from '#kestrel-admin/i18n/en'
import { EditorContent, type Editor } from '@tiptap/vue-3'
import Richtext from './field/Richtext.vue'

const text = (options: Record<string, unknown> = {}) => ({ type: 'text', required: false, unique: false, options })
const said = (where: string) =>
  `The text contains a control character (U+0007)${where}. On the website it can appear as a box.`
const at = (position: number) => said(` at position ${position}`)

const cases: {
  name: string
  component: Component
  props: Record<string, unknown>
  model: string
  selector: string
  hint: string
  held: (value: unknown) => unknown
  cleaned: string
}[] = [
  {
    name: 'a text field',
    component: Text,
    props: { id: 'title', name: 'Title', locale: 'en', field: text(), modelValue: 'ab\u0007c' },
    model: 'modelValue',
    selector: 'input',
    hint: at(3),
    held: (value) => value,
    cleaned: 'abc',
  },
  {
    name: 'a text of several lines',
    component: Text,
    props: { id: 'intro', name: 'Intro', locale: 'en', field: text({ multiline: true }), modelValue: 'one\ntwo\u0007' },
    model: 'modelValue',
    selector: 'textarea',
    hint: said(' in line 2, character 4'),
    held: (value) => value,
    cleaned: 'one\ntwo',
  },
  {
    name: 'a rich text',
    component: Richtext,
    props: {
      id: 'prose',
      name: 'Prose',
      locale: 'en',
      field: { type: 'richtext', required: false, unique: false, options: {} },
      modelValue: '<p>ab\u0007</p>',
    },
    model: 'modelValue',
    selector: '.tiptap',
    hint: said(''),
    held: (value) => value,
    cleaned: '<p>ab</p>',
  },
  {
    name: 'the alternative text of a picture',
    component: MediaAltField,
    props: { isImage: true, missing: false, origin: null, modelValue: 'a\u0007' },
    model: 'modelValue',
    selector: 'textarea',
    hint: said(' in line 1, character 2'),
    held: (value) => value,
    cleaned: 'a',
  },
]

describe('the hint at a field for a control character', () => {
  async function mounted({ component, props, model }: Pick<(typeof cases)[number], 'component' | 'props' | 'model'>) {
    const held: { value: unknown } = { value: props[model] }
    const wrapper = await mountSuspended(component, {
      props: {
        ...props,
        [`onUpdate:${model}`]: (value: unknown) => {
          held.value = value
          return wrapper.setProps({ [model]: value })
        },
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    return { wrapper, held }
  }

  it.each(cases)('stands at $name, and Remove takes the character out', async (one) => {
    const { wrapper, held } = await mounted(one)
    expect(wrapper.find('.ui-field__warning').text()).toContain(one.hint)
    expect(wrapper.find('.ui-field__warning').text()).toContain('Remove the character.')
    const field = wrapper.find(one.selector)
    expect(field.attributes('aria-describedby')).toContain(wrapper.find('.ui-field__warning').attributes('id'))

    const button = wrapper.find('.ui-hint-remove')
    expect([button.text(), button.attributes('aria-label')]).toEqual([
      'Remove character',
      `Remove character: ${String(one.props.label ?? one.props.name ?? en['mediaViewer.alt'])}`,
    ])
    if (button.element instanceof HTMLElement) button.element.focus()
    await button.trigger('click')
    await nextTick()

    expect(one.held(held.value)).toBe(one.cleaned)
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.find('.ui-hint-remove').exists()).toBe(false)
    expect(wrapper.text()).toContain('control characters removed.')
    await nextTick()
    expect(document.activeElement).toBe(wrapper.find(one.selector).element)
  })

  it('gives a removal in rich text back to the undo of the editor', async () => {
    const { wrapper, held } = await mounted(cases.find((one) => one.component === Richtext)!)
    await wrapper.find('.ui-hint-remove').trigger('click')
    await nextTick()
    const { editor } = wrapper.findComponent(EditorContent).props() as { editor: Editor }
    editor.setOptions({ editorProps: { handleScrollToSelection: () => true } })
    editor.commands.undo()
    await nextTick()
    expect(held.value).toBe('<p>ab\u0007</p>')
    expect(wrapper.find('.ui-hint-remove').exists()).toBe(true)
  })

  it('shows a stored line break of a field of one line as a space, says so, and changes nothing until it is edited', async () => {
    const { wrapper, held } = await mounted({
      ...cases[0]!,
      props: { ...cases[0]!.props, modelValue: 'one\ntwo\r\nthree' },
    })
    const input = wrapper.find('input')
    expect(input.element.value).toBe('one two three')
    expect(wrapper.find('.ui-field__warning').text()).toBe(
      'The text contains a line break, and the field has one line only. Editing turns it into a space.',
    )
    expect(wrapper.find('.ui-hint-remove').exists()).toBe(false)
    expect(held.value).toBe('one\ntwo\r\nthree')
    await input.setValue('one two three!')
    expect(held.value).toBe('one two three!')
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
  })

  it('stands beside another warning of the field, and gives way to an error', async () => {
    const { wrapper } = await mounted(cases[0]!)
    await wrapper.setProps({ gap: 'Needed to publish.' })
    expect(wrapper.find('.ui-field__warning').text()).toContain('Needed to publish.')
    expect(wrapper.find('.ui-field__warning').text()).toContain(at(3))
    await wrapper.setProps({ error: 'Required' })
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    expect(wrapper.find('.ui-hint-remove').exists()).toBe(false)
  })

  it('offers no removal where the field cannot be written', async () => {
    const { wrapper } = await mounted({ ...cases[0]!, props: { ...cases[0]!.props, disabled: true } })
    expect(wrapper.find('.ui-hint-remove').attributes('disabled')).toBeDefined()
  })

  it('stands at the title and the description of the search result', async () => {
    const updates: unknown[] = []
    const wrapper = await mountSuspended(SeoFields, {
      props: {
        value: { title: 'a\u0007', description: 'b\u0007' },
        locale: 'en',
        onUpdate: (seo: unknown) => {
          updates.push(seo)
        },
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await nextTick()
    const warnings = wrapper.findAll('.ui-field__warning').map((line) => line.text())
    expect(warnings[0]).toContain(at(2))
    expect(warnings[1]).toContain(said(' in line 1, character 2'))
    await wrapper.findAll('.ui-hint-remove')[1]!.trigger('click')
    expect(updates).toEqual([{ title: 'a\u0007', description: 'b' }])
  })
})
