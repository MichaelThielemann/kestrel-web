import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { fieldComponents, registerFieldComponent } from '#kestrel-admin/utils/field-registry'
import { registerFieldEmpty, resolveFieldEmpty } from '#kestrel-admin/utils/field-empty'
import { interpolate } from '#kestrel-admin/composables/useT'
import { refusedControl } from '../../utils/go-to-place'
import FieldRenderer from './Renderer.vue'

const Duration = defineComponent({ name: 'Duration', setup: () => () => h('div', { class: 'duration' }, 'duration') })

const durationField: FieldDef = { type: 'duration', storageType: 'number', label: 'Duration' }

afterEach(() => {
  delete fieldComponents.duration
  delete fieldComponents.text
})

async function mountField(field: FieldDef) {
  return mountSuspended(FieldRenderer, { props: { field, name: 'duration', locale: 'de', modelValue: 12 } })
}

describe('field Renderer and the component registry', () => {
  it('falls back to the storage type and says so when the declared type has no component', async () => {
    const wrapper = await mountField(durationField)
    expect(wrapper.find('input').exists()).toBe(true)
    expect(wrapper.find('.field-fallback-note').text()).toBe(
      interpolate(en['field.customType.unregistered'], { type: 'duration' }),
    )
    wrapper.unmount()
  })

  it('picks up a component registered after the field first rendered', async () => {
    const wrapper = await mountField(durationField)
    expect(wrapper.find('.duration').exists()).toBe(false)

    registerFieldComponent('duration', Duration)
    await nextTick()

    expect(wrapper.find('.duration').exists()).toBe(true)
    expect(wrapper.find('.field-fallback-note').exists()).toBe(false)
    wrapper.unmount()
  })

  it('takes a registered component over the built-in one of the same type', async () => {
    registerFieldComponent('text', Duration)
    const wrapper = await mountSuspended(FieldRenderer, {
      props: { field: { type: 'text', label: 'Title' }, name: 'title', locale: 'en', modelValue: '' },
    })
    expect(wrapper.find('.duration').exists()).toBe(true)
    expect(wrapper.find('input').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the unsupported note when neither the declared nor a storage type resolves', async () => {
    const wrapper = await mountField({ type: 'duration', label: 'Duration' })
    expect(wrapper.find('.field-unsupported').exists()).toBe(true)
    expect(wrapper.get('.field-unsupported__note').text()).toBe(
      interpolate(en['field.unsupported'], { type: 'duration' }),
    )
    expect(wrapper.find('.field-fallback-note').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each([
    [
      'refused',
      { error: `Not allowed.\n${en['fix.label']}: Ask your administrator.` },
      '.ui-fieldset__error',
      'true',
      false,
    ],
    ['still empty', { gap: 'Required to publish.' }, '.ui-fieldset__warning', undefined, true],
  ] as const)(
    'marks a field of an unknown type that is %s like any other, with what is wrong at it',
    async (_state, said, line, invalid, warned) => {
      const wrapper = await mountSuspended(FieldRenderer, {
        props: {
          field: { type: 'duration', label: 'Duration' },
          name: 'duration',
          locale: 'en',
          modelValue: 12,
          ...said,
        },
      })
      const note = wrapper.get('.field-unsupported__note')
      expect(wrapper.get(line).text()).toContain('error' in said ? 'Not allowed.' : said.gap)
      expect(note.attributes('aria-invalid')).toBe(invalid)
      expect(note.classes('is-warning')).toBe(warned)
      expect(note.attributes('aria-describedby')).toContain(wrapper.get(line).attributes('id'))
      expect(refusedControl(wrapper.get('.ui-fieldset').element)).toBe(invalid ? note.element : undefined)
      wrapper.unmount()
    },
  )

  it.each([
    ['text', { type: 'text', label: 'Title', hint: 'Shown in the browser tab.' }, 'input'],
    ['number', { type: 'number', label: 'Count', hint: 'Shown in the browser tab.' }, 'input'],
    [
      'choice as select',
      {
        type: 'choice',
        label: 'Kind',
        hint: 'Shown in the browser tab.',
        options: { choices: [{ value: 'a', label: 'A' }], display: 'select' },
      },
      '[role="combobox"]',
    ],
  ] satisfies Array<[string, FieldDef, string]>)(
    'shows the hint of a %s field and ties it to the input',
    async (_name, field, control) => {
      const wrapper = await mountSuspended(FieldRenderer, {
        props: { field, name: 'title', locale: 'en', modelValue: null },
      })
      const hint = wrapper.get('.ui-field__hint')
      expect(hint.text()).toBe('Shown in the browser tab.')
      expect(wrapper.get(control).attributes('aria-describedby')).toContain(hint.attributes('id'))
      wrapper.unmount()
    },
  )

  it('shows the hint of a boolean field below its legend and ties it to the group', async () => {
    const wrapper = await mountSuspended(FieldRenderer, {
      props: {
        field: { type: 'boolean', label: 'Featured', hint: 'Shown on the start page.' },
        name: 'featured',
        locale: 'en',
        modelValue: false,
      },
    })
    const hint = wrapper.get('.ui-fieldset__hint')
    expect(hint.text()).toBe('Shown on the start page.')
    expect(wrapper.get('[aria-describedby]').attributes('aria-describedby')).toContain(hint.attributes('id'))
    wrapper.unmount()
  })

  it('shows the hint of a repeater field and ties it to the group', async () => {
    const wrapper = await mountSuspended(FieldRenderer, {
      props: {
        field: {
          type: 'repeater',
          label: 'Items',
          hint: 'One line per item.',
          options: { fields: { label: { type: 'text' } } },
        },
        name: 'items',
        locale: 'en',
        modelValue: [],
      },
    })
    const hint = wrapper.get('.ui-fieldset__hint')
    expect(hint.text()).toBe('One line per item.')
    expect(wrapper.get('.ui-repeater__add').attributes('aria-describedby')).toContain(hint.attributes('id'))
    wrapper.unmount()
  })

  it('resolves a localized hint to the admin language', async () => {
    const wrapper = await mountSuspended(FieldRenderer, {
      props: {
        field: { type: 'text', label: 'Title', hint: { en: 'English hint', de: 'Deutscher Hinweis' } },
        name: 'title',
        locale: 'en',
        modelValue: '',
      },
    })
    expect(wrapper.get('.ui-field__hint').text()).toMatch(/^(English hint|Deutscher Hinweis)$/)
    wrapper.unmount()
  })

  it('shows no hint element for a field without one', async () => {
    const wrapper = await mountSuspended(FieldRenderer, {
      props: { field: { type: 'text', label: 'Title' }, name: 'title', locale: 'en', modelValue: '' },
    })
    expect(wrapper.find('.ui-field__hint').exists()).toBe(false)
    expect(wrapper.get('input').attributes('aria-describedby')).toBeUndefined()
    wrapper.unmount()
  })

  it('uses the component the playground registers for its own color type', async () => {
    const wrapper = await mountSuspended(FieldRenderer, {
      props: {
        field: { type: 'color', storageType: 'text', label: 'Accent' },
        name: 'accent',
        locale: 'de',
        modelValue: '#2266cc',
      },
    })
    expect(wrapper.find('.color-field__swatch').exists()).toBe(true)
    expect(wrapper.find('.field-fallback-note').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('field Renderer and the language of the edited content', () => {
  function mountText(options: { localized?: boolean; multiline?: boolean }) {
    const field: FieldDef = {
      type: 'text',
      label: 'Title',
      ...(options.localized === undefined ? {} : { localized: options.localized }),
      ...(options.multiline ? { options: { multiline: true } } : {}),
    }
    return mountSuspended(FieldRenderer, { props: { field, name: 'title', locale: 'en', modelValue: 'Hello' } })
  }

  it('puts the edited locale on the input of a localized text field and on nothing else', async () => {
    const wrapper = await mountText({ localized: true })
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    expect(wrapper.get('label').attributes('lang')).toBeUndefined()
    expect(wrapper.get('input').attributes('aria-label')).toBeUndefined()
    expect(wrapper.findAll('[lang]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('puts the edited locale on the textarea of a localized multiline text field', async () => {
    const wrapper = await mountText({ localized: true, multiline: true })
    expect(wrapper.get('textarea').attributes('lang')).toBe('en')
    wrapper.unmount()
  })

  it.each([{ localized: false }, {}])(
    'leaves the input of a text field without localized content alone: %j',
    async (options) => {
      const wrapper = await mountText(options)
      expect(wrapper.get('input').attributes('lang')).toBeUndefined()
      expect(wrapper.find('[lang]').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it('puts the edited locale on the editor of a localized rich-text field, not on its toolbar or frame', async () => {
    const field: FieldDef = { type: 'richtext', label: 'Intro', localized: true }
    const wrapper = await mountSuspended(FieldRenderer, {
      props: { field, name: 'intro', locale: 'en', modelValue: '<p>Hello</p>' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    expect(wrapper.get('.ProseMirror').attributes('lang')).toBe('en')
    expect(wrapper.get('.ui-richtext').attributes('lang')).toBeUndefined()
    expect(wrapper.get('.ui-rt-toolbar').attributes('lang')).toBeUndefined()
    expect(wrapper.findAll('[lang]')).toHaveLength(1)
    wrapper.unmount()
  })

  it('leaves the editor of a rich-text field without localized content alone', async () => {
    const field: FieldDef = { type: 'richtext', label: 'Intro' }
    const wrapper = await mountSuspended(FieldRenderer, {
      props: { field, name: 'intro', locale: 'en', modelValue: '<p>Hello</p>' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
    expect(wrapper.find('[lang]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('field empty registry', () => {
  it('takes the declared empty value from shared/field-types.ts', () => {
    expect(resolveFieldEmpty('color')?.()).toBe('#2266cc')
  })

  it('takes a late registration', () => {
    expect(resolveFieldEmpty('duration')).toBeUndefined()
    registerFieldEmpty('duration', () => 0)
    expect(resolveFieldEmpty('duration')?.()).toBe(0)
  })
})
