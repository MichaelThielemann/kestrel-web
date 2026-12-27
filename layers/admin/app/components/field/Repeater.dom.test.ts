import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import type { EditorFormContext } from '../../utils/editor-form-context'
import { nextTick, ref } from 'vue'
import { rowNotesKey } from '../../utils/row-notes'
import Repeater from './Repeater.vue'

const subFields: Record<string, FieldDef> = { label: { type: 'text', required: true } }
const field: FieldDef = { type: 'repeater', options: { fields: subFields } }

const itemLabel = (n: number) => interpolate(en['field.repeater.item_label'], { n })
const insertLabel = (n: number) => interpolate(en['field.repeater.insert_label'], { n })
const rowName = (n: number, title: string) => interpolate(en['field.repeater.row_name'], { n, title })
const controlLabel =
  (key: 'move_up' | 'move_down' | 'duplicate_label' | 'remove_label') => (n: number, title: string) =>
    interpolate(en[`field.repeater.${key}`], { row: rowName(n, title) })
const moveUpLabel = controlLabel('move_up')
const moveDownLabel = controlLabel('move_down')
const duplicateLabel = controlLabel('duplicate_label')
const removeLabel = controlLabel('remove_label')

function mountRepeater(modelValue: Record<string, unknown>[]) {
  return mountSuspended(Repeater, {
    props: { field, name: 'Items', locale: 'en', modelValue },
  })
}

describe('Repeater', () => {
  it('renders one row per entry of the model value', async () => {
    const wrapper = await mountRepeater([{ label: 'First' }, { label: 'Second' }])
    const rows = wrapper.findAll('.ui-repeater__row[role="group"]')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.attributes('aria-label')).toBe(rowName(1, 'First'))
    expect(rows[1]!.attributes('aria-label')).toBe(rowName(2, 'Second'))
    const inputs = wrapper.findAll('input')
    expect(inputs[0]!.element.value).toBe('First')
    expect(inputs[1]!.element.value).toBe('Second')
  })

  it('gives every row control an accessible name from the i18n table', async () => {
    const wrapper = await mountRepeater([{ label: 'First' }, { label: '' }])
    expect(wrapper.get(`button[aria-label="${insertLabel(1)}"]`)).toBeTruthy()
    expect(wrapper.get(`button[aria-label="${moveUpLabel(1, 'First')}"]`)).toBeTruthy()
    expect(wrapper.get(`button[aria-label="${moveDownLabel(1, 'First')}"]`)).toBeTruthy()
    expect(wrapper.get(`button[aria-label="${duplicateLabel(1, 'First')}"]`)).toBeTruthy()
    expect(wrapper.get(`button[aria-label="${removeLabel(1, 'First')}"]`)).toBeTruthy()
    expect(wrapper.findAll('.ui-repeater__row[role="group"]')[1]!.attributes('aria-label')).toBe(itemLabel(2))
    expect(
      wrapper.get(`button[aria-label="${interpolate(en['field.repeater.remove_label'], { row: itemLabel(2) })}"]`),
    ).toBeTruthy()
    expect(wrapper.get('.ui-repeater__add').text()).toBe(en['field.repeater.add'])
    expect(wrapper.get('.ui-repeater__add .ui-button__icon').attributes('data-icon')).toBe('plus')
  })

  it('adds a row through the add button and emits the updated value', async () => {
    const wrapper = await mountRepeater([{ label: 'First' }])
    await wrapper.get('.ui-repeater__add').trigger('click')
    expect(wrapper.findAll('.ui-repeater__row[role="group"]')).toHaveLength(2)
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.at(-1)?.[0]).toEqual([{ label: 'First' }, { label: '' }])
  })

  it('removes a row through its remove button and emits the updated value', async () => {
    const wrapper = await mountRepeater([{ label: 'First' }, { label: 'Second' }])
    await wrapper.get(`button[aria-label="${removeLabel(1, 'First')}"]`).trigger('click')
    expect(wrapper.findAll('.ui-repeater__row[role="group"]')).toHaveLength(1)
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.at(-1)?.[0]).toEqual([{ label: 'Second' }])
  })

  it('reorders a row when its move-down control is activated (a native, enabled button a real browser also activates with Enter or Space)', async () => {
    const wrapper = await mountRepeater([{ label: 'First' }, { label: 'Second' }])
    const moveDown = wrapper.get(`button[aria-label="${moveDownLabel(1, 'First')}"]`)
    expect(moveDown.element.tagName).toBe('BUTTON')
    expect(moveDown.attributes('type')).toBe('button')
    expect(moveDown.attributes('tabindex')).toBeUndefined()
    expect(moveDown.attributes('disabled')).toBeUndefined()
    await moveDown.trigger('click')
    const emitted = wrapper.emitted('update:modelValue')
    expect(emitted?.at(-1)?.[0]).toEqual([{ label: 'Second' }, { label: 'First' }])
  })

  it('marks the move-up control on the first row and the move-down control on the last row as disabled, keeping them focusable', async () => {
    const wrapper = await mountRepeater([{ label: 'First' }, { label: 'Second' }])
    for (const name of [moveUpLabel(1, 'First'), moveDownLabel(2, 'Second')]) {
      const button = wrapper.get(`button[aria-label="${name}"]`)
      expect(button.attributes('aria-disabled')).toBe('true')
      expect(button.attributes('disabled')).toBeUndefined()
    }
  })

  it('keeps the focus on the arrow of a row that reached the end, where pressing again moves and deletes nothing', async () => {
    const wrapper = await mountSuspended(Repeater, {
      attachTo: document.body,
      props: {
        field,
        name: 'Items',
        locale: 'en',
        modelValue: [{ label: 'One' }, { label: 'Two' }, { label: 'Three' }],
      },
    })
    const press = async () => {
      const focused = document.activeElement
      if (focused instanceof HTMLElement) focused.click()
      await nextTick()
      await nextTick()
    }
    const start = wrapper.get(`button[aria-label="${moveDownLabel(2, 'Two')}"]`).element
    if (start instanceof HTMLElement) start.focus()
    await press()
    const reached = wrapper.get(`button[aria-label="${moveDownLabel(3, 'Two')}"]`).element
    expect(document.activeElement).toBe(reached)
    const changes = wrapper.emitted('update:modelValue')?.length
    for (let n = 0; n < 5; n++) await press()
    expect(wrapper.findAll('.ui-repeater__row[role="group"]')).toHaveLength(3)
    expect(wrapper.emitted('update:modelValue')?.length).toBe(changes)
    expect(document.activeElement).toBe(reached)
    expect(
      wrapper
        .get('.ui-repeater__live')
        .text()
        .replace(/\u200B/g, ''),
    ).toBe(interpolate(en['field.repeater.last_row'], { row: rowName(3, 'Two') }))
    wrapper.unmount()
  })

  it('puts the focus on a row header after a removal, the next one, else the one before, else on the add button', async () => {
    const wrapper = await mountSuspended(Repeater, {
      attachTo: document.body,
      props: {
        field,
        name: 'Items',
        locale: 'en',
        modelValue: [{ label: 'One' }, { label: 'Two' }, { label: 'Three' }],
      },
    })
    const toggle = (n: number) => wrapper.findAll('.ui-repeater__toggle')[n]!.element
    const remove = async (n: number, title: string) => {
      await wrapper.get(`button[aria-label="${removeLabel(n, title)}"]`).trigger('click')
      await nextTick()
      await nextTick()
    }
    await remove(2, 'Two')
    expect(document.activeElement).toBe(toggle(1))
    await remove(2, 'Three')
    expect(document.activeElement).toBe(toggle(0))
    await remove(1, 'One')
    expect(document.activeElement).toBe(wrapper.get('.ui-repeater__add').element)
    wrapper.unmount()
  })
})

describe('Repeater and input a field cannot turn into a value', () => {
  const jsonRows: FieldDef = { type: 'repeater', options: { fields: { meta: { type: 'json' } } } }

  async function mountJsonRepeater(scope?: string) {
    const markInvalid = vi.fn<EditorFormContext['markInvalid']>()
    const provide: Record<symbol, unknown> = {
      [editorFormContextKey]: boundaryCast<EditorFormContext>({ markInvalid }, 'host'),
    }
    if (scope) provide[fieldScopeKey] = scope
    const wrapper = await mountSuspended(Repeater, {
      props: {
        field: jsonRows,
        name: 'Items',
        fieldKey: 'items',
        locale: 'en',
        modelValue: [{ meta: { a: 1 } }, { meta: { b: 2 } }],
      },
      global: { provide },
    })
    return { wrapper, markInvalid }
  }

  it('marks the repeater and not a field of the same name on the top level', async () => {
    const { wrapper, markInvalid } = await mountJsonRepeater()
    await wrapper.findAll('textarea')[0]!.setValue('{')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'items',
      expect.any(Symbol),
      true,
      expect.any(String),
      expect.any(String),
      expect.any(String),
    )
    expect(markInvalid.mock.calls.some(([key]) => key === 'meta')).toBe(false)
    wrapper.unmount()
  })

  it('keeps the repeater marked while one of two rows is still invalid', async () => {
    const { wrapper, markInvalid } = await mountJsonRepeater()
    const [first, second] = wrapper.findAll('textarea')
    await first!.setValue('{')
    await second!.setValue('{')
    const firstToken = markInvalid.mock.calls[0]?.[1]
    const secondToken = markInvalid.mock.calls[1]?.[1]
    expect(firstToken).not.toBe(secondToken)

    await first!.setValue('{ "a": 2 }')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'items',
      firstToken,
      false,
      expect.any(String),
      expect.any(String),
      expect.any(String),
    )
    expect(
      markInvalid.mock.calls.filter(([, token, invalid]) => token === secondToken && invalid === false),
    ).toHaveLength(0)
    wrapper.unmount()
  })

  it('takes the mark of a removed row back', async () => {
    const { wrapper, markInvalid } = await mountJsonRepeater()
    await wrapper.findAll('textarea')[0]!.setValue('{')
    const token = markInvalid.mock.calls[0]?.[1]
    await wrapper.get('.ui-repeater__remove').trigger('click')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'items',
      token,
      false,
      expect.any(String),
      expect.any(String),
      expect.any(String),
    )
    wrapper.unmount()
  })

  it('reports under the scope it sits in when it is itself inside a block', async () => {
    const { wrapper, markInvalid } = await mountJsonRepeater('blocks:b1')
    await wrapper.findAll('textarea')[0]!.setValue('{')
    expect(markInvalid).toHaveBeenLastCalledWith(
      'blocks:b1',
      expect.any(Symbol),
      true,
      expect.any(String),
      expect.any(String),
      expect.any(String),
    )
    wrapper.unmount()
  })
})

describe('Repeater and the language of the edited content', () => {
  const rowsOf = (options: { localized?: boolean }): FieldDef => ({
    type: 'repeater',
    ...options,
    options: { fields: { label: { type: 'text' }, note: { type: 'text', options: { multiline: true } } } },
  })

  function mountRows(field: FieldDef) {
    return mountSuspended(Repeater, {
      props: {
        field,
        name: 'Items',
        locale: 'en',
        modelValue: [
          { label: 'First', note: 'a' },
          { label: 'Second', note: 'b' },
        ],
      },
    })
  }

  it('puts the edited locale on the text inputs of every row of a localized repeater', async () => {
    const wrapper = await mountRows(rowsOf({ localized: true }))
    const inputs = [...wrapper.findAll('input'), ...wrapper.findAll('textarea')]
    expect(inputs).toHaveLength(4)
    inputs.forEach((input) => expect(input.attributes('lang')).toBe('en'))
    expect(wrapper.findAll('[lang]')).toHaveLength(4)
    wrapper.unmount()
  })

  it('leaves the inputs of a repeater without localized content alone', async () => {
    const wrapper = await mountRows(rowsOf({ localized: false }))
    expect(wrapper.find('[lang]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('carries the locale into a repeater nested in a localized one', async () => {
    const nested: FieldDef = {
      type: 'repeater',
      localized: true,
      options: { fields: { inner: { type: 'repeater', options: { fields: { text: { type: 'text' } } } } } },
    }
    const wrapper = await mountSuspended(Repeater, {
      props: { field: nested, name: 'Outer', locale: 'en', modelValue: [{ inner: [{ text: 'Deep' }] }] },
    })
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    wrapper.unmount()
  })

  it('does not change the sub-field definitions the editor hands in', async () => {
    const label: FieldDef = { type: 'text' }
    const field: FieldDef = { type: 'repeater', localized: true, options: { fields: { label } } }
    const wrapper = await mountSuspended(Repeater, {
      props: { field, name: 'Items', locale: 'en', modelValue: [{ label: 'First' }] },
    })
    expect(wrapper.get('input').attributes('lang')).toBe('en')
    expect(label).toEqual({ type: 'text' })
    wrapper.unmount()
  })

  it('holds the add button in the box of an empty list, below the text, and under the rows otherwise', async () => {
    const wrapper = await mountRepeater([])
    const box = wrapper.get('.ui-repeater__empty')
    expect(box.text()).toBe(`${en['field.repeater.empty']}${en['field.repeater.add']}`)
    expect(box.find('.ui-empty__icon').exists()).toBe(false)
    await box.get('.ui-repeater__add').trigger('click')
    expect(wrapper.find('.ui-repeater__empty').exists()).toBe(false)
    expect(wrapper.findAll('.ui-repeater__add')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows a required repeater with its error as the shared field error and marks the empty box invalid', async () => {
    const required: FieldDef = { type: 'repeater', required: true, options: { fields: subFields } }
    const wrapper = await mountSuspended(Repeater, {
      props: { field: required, name: 'Facts', locale: 'en', modelValue: [], error: 'This field is required.' },
    })
    expect(wrapper.get('.ui-fieldset__required').text()).toBe('*')
    expect(wrapper.get('.ui-fieldset').attributes('data-invalid')).toBe('true')
    expect(wrapper.get('.ui-repeater__add').attributes('aria-invalid')).toBe('true')
    const error = wrapper.get('.ui-fieldset__error')
    expect(error.attributes('role')).toBe('alert')
    expect(error.find('svg, .ui-icon').exists()).toBe(true)
    expect(error.text()).toBe('This field is required.')
    wrapper.unmount()
  })
  describe('with a row limit', () => {
    const limited = (max: number): FieldDef => ({ type: 'repeater', options: { fields: subFields, max } })
    const mountLimited = (max: number, modelValue: Record<string, unknown>[], gap?: string) =>
      mountSuspended(Repeater, { props: { field: limited(max), name: 'Items', locale: 'en', modelValue, gap } })

    it('counts the rows against the limit and leaves every add control open below it', async () => {
      const wrapper = await mountLimited(3, [{ label: 'First' }, { label: 'Second' }])
      expect(wrapper.get('.ui-fieldset__counter').text()).toBe(
        interpolate(en['field.repeater.count_of_other'], { n: 2, max: 3 }),
      )
      expect(wrapper.find('.ui-fieldset__warning').exists()).toBe(false)
      expect(wrapper.get('.ui-repeater__add').attributes('aria-disabled')).toBeUndefined()
      expect(wrapper.get(`button[aria-label="${duplicateLabel(1, 'First')}"]`).attributes('disabled')).toBeUndefined()
      wrapper.unmount()
    })

    it('frames the add button of a list with too few rows like the field it stands for, and not one that is full', async () => {
      const few = await mountLimited(3, [{ label: 'First' }], 'Too few rows.')
      expect(few.get('.ui-repeater__add').classes()).toContain('is-warning')
      few.unmount()
      const full = await mountLimited(1, [{ label: 'First' }], 'Another cause.')
      expect(full.get('.ui-repeater__add').classes()).not.toContain('is-warning')
      full.unmount()
    })

    it('adds the last allowed row, then blocks adding with the reason, keeping the button focusable', async () => {
      const wrapper = await mountLimited(2, [{ label: 'First' }])
      await wrapper.get('.ui-repeater__add').trigger('click')
      expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual([{ label: 'First' }, { label: '' }])
      const add = wrapper.get('.ui-repeater__add')
      expect(add.attributes('aria-disabled')).toBe('true')
      expect(add.attributes('disabled')).toBeUndefined()
      const reason = wrapper.get('.ui-fieldset__note')
      expect(wrapper.find('.ui-fieldset__warning, .ui-fieldset__counter--warning').exists()).toBe(false)
      expect(reason.text()).toBe(interpolate(en['field.repeater.limit_reached_other'], { count: 2 }))
      expect(add.attributes('aria-describedby')?.split(' ')).toContain(reason.attributes('id'))
      wrapper.unmount()
    })

    it('ignores add at the limit and offers no insert or duplicate control', async () => {
      const wrapper = await mountLimited(1, [{ label: 'First' }])
      await wrapper.get('.ui-repeater__add').trigger('click')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      for (const label of [insertLabel(1), insertLabel(2), duplicateLabel(1, 'First')])
        expect(wrapper.find(`button[aria-label="${label}"]`).exists()).toBe(false)
      expect(wrapper.find(`button[aria-label="${removeLabel(1, 'First')}"]`).exists()).toBe(true)
      expect(wrapper.findAll('.ui-insert-divider--idle')).toHaveLength(1)
      expect(wrapper.findAll('.ui-repeater__duplicate-gap')).toHaveLength(1)
      expect(wrapper.get('.ui-fieldset__note').text()).toBe(
        interpolate(en['field.repeater.limit_reached_one'], { count: 1 }),
      )
      wrapper.unmount()
    })

    it('names a list above the limit, keeps its rows and still lets the editor remove one', async () => {
      const wrapper = await mountLimited(1, [{ label: 'First' }, { label: 'Second' }], 'Two are too many.')
      expect(wrapper.get('.ui-fieldset__warning').text()).toBe('Two are too many.')
      expect(wrapper.get('.ui-fieldset__counter').classes()).toContain('ui-fieldset__counter--warning')
      expect(wrapper.findAll('.ui-repeater__row[role="group"]')).toHaveLength(2)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      await wrapper.get(`button[aria-label="${removeLabel(2, 'Second')}"]`).trigger('click')
      expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual([{ label: 'First' }])
      wrapper.unmount()
    })

    it('shows no limit text in a repeater without a limit', async () => {
      const wrapper = await mountRepeater([{ label: 'First' }])
      expect(wrapper.get('.ui-fieldset__counter').text()).toBe(interpolate(en['field.repeater.count_one'], { n: 1 }))
      expect(wrapper.find('.ui-fieldset__warning').exists()).toBe(false)
      wrapper.unmount()
    })
  })
})

describe('Repeater row notes', () => {
  const noteField: FieldDef = { type: 'repeater', options: { fields: { from: { type: 'text' } } } }

  it('describes the noted field by the row note and says it once, politely, after a pause', async () => {
    vi.useFakeTimers()
    try {
      const notes = ref<Record<string, Record<number, { text: string; field: string }[]>>>({})
      const wrapper = await mountSuspended(Repeater, {
        props: {
          field: noteField,
          name: 'Rules',
          fieldKey: 'rules',
          locale: 'en',
          modelValue: [{ from: '/a' }, { from: '/b' }],
        },
        global: { provide: { [rowNotesKey as symbol]: notes } },
      })
      notes.value = { rules: { 1: [{ text: 'Matches a live page', field: 'from' }] } }
      await vi.advanceTimersByTimeAsync(1000)
      await nextTick()
      const note = wrapper.get('.redirect-note')
      expect(note.text()).toBe('Matches a live page')
      expect(wrapper.findAll('input')[1]!.attributes('aria-describedby')).toContain(note.attributes('id'))
      expect(wrapper.findAll('input')[0]!.attributes('aria-describedby') ?? '').not.toContain(note.attributes('id'))
      expect(wrapper.get('.ui-repeater__live').text()).toBe('Matches a live page')
      expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
