import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
import { computed, defineComponent, h, nextTick, reactive, ref, type Component } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef, SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { useAdminLang } from '#kestrel-admin/composables/useAdminLang'
import { catalogTranslate } from '../../i18n/__fixtures__/catalog-translate'
import { useEditFormValidation } from '../../composables/useEditFormValidation'
import { editorFormContextKey, type EditorFormContext } from '../../utils/editor-form-context'
import { rowMemoryKey } from '../../utils/row-memory'
import FieldNumber from './Number.vue'
import FieldRepeater from './Repeater.vue'
import BlockFields from '../BlockFields.vue'
import { useNumberField } from '../../composables/useNumberField'
import UiField from '../ui/Field.vue'
import UiNumberInput from '../ui/NumberInput.vue'

const meta = boundaryCast<SerializedField>(
  { type: 'number', required: false, unique: false, options: { integer: false } },
  'json',
)
const rows = boundaryCast<SerializedField>(
  { type: 'repeater', required: false, unique: false, options: { fields: { amount: meta } } },
  'json',
)

async function mountForm(
  component: Component,
  props: () => Record<string, unknown>,
  fields: Record<string, SerializedField>,
  values: Record<string, unknown>,
  lang: 'de' | 'en' = 'de',
  blocksField = '',
) {
  const adminLang = useAdminLang()
  const before = adminLang.value
  adminLang.value = lang
  onTestFinished(() => {
    adminLang.value = before
  })
  const state = reactive(values)
  const validation = useEditFormValidation({
    fields: ref(fields),
    values: state,
    blocksField: computed(() => blocksField),
    t: catalogTranslate(lang),
    written: () => Object.keys(fields),
  })
  const shown = ref(true)
  const Host = defineComponent({ render: () => (shown.value ? h(component, props()) : h('div')) })
  const wrapper = await mountSuspended(Host, {
    attachTo: document.body,
    global: {
      provide: {
        [editorFormContextKey as symbol]: boundaryCast<EditorFormContext>(
          { markInvalid: validation.markInvalid, kept: validation.kept },
          'host',
        ),
        [rowMemoryKey as symbol]: validation.rowMemory,
      },
    },
  })
  onTestFinished(() => wrapper.unmount())
  const toggle = async () => {
    shown.value = !shown.value
    await nextTick()
    await nextTick()
  }
  return { wrapper, validation, state, toggle }
}

async function mountEntry(initial: number | null = null, lang: 'de' | 'en' = 'de', field: SerializedField = meta) {
  const values: Record<string, unknown> = { amount: initial }
  const state = reactive(values)
  const form = await mountForm(
    FieldNumber,
    () => ({
      field: boundaryCast<FieldDef>({ ...field, label: 'Amount' }, 'json'),
      name: 'Amount',
      fieldKey: 'amount',
      locale: 'en',
      id: 'amount',
      modelValue: state.amount,
      'onUpdate:modelValue': (next: unknown) => {
        state.amount = next
      },
    }),
    { amount: field },
    state,
    lang,
  )
  return { ...form, state }
}

const input = () => document.body.querySelector<HTMLInputElement>('input[role="spinbutton"]')!

async function type(text: string, element = input()) {
  element.value = text
  element.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

async function leave(element = input()) {
  element.dispatchEvent(new FocusEvent('blur'))
  await nextTick()
}

async function enter(text: string, element = input()) {
  await type(text, element)
  await leave(element)
}

async function press(key: string) {
  input().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  await nextTick()
}

const noteText = () => document.body.querySelector('.ui-field .ui-note-line__text')?.textContent?.trim() ?? ''
const errorText = () => document.body.querySelector('.ui-field__error')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

describe('a number field', () => {
  it('reads the notation of the admin language, shows the value without grouping and says how it was read', async () => {
    const { state } = await mountEntry()
    await enter('1.234,5')
    expect(state.amount).toBe(1234.5)
    expect(input().value).toBe('1234,5')
    expect(noteText()).toBe('Als 1234,5 gelesen.')
    expect(input().getAttribute('aria-describedby')).toContain('amount-note')
  })

  it('reads the English notation in an English admin', async () => {
    const { state } = await mountEntry(null, 'en')
    await enter('1,234')
    expect(state.amount).toBe(1234)
    expect(input().value).toBe('1234')
    expect(noteText()).toBe('Read as 1234.')
  })

  it('has no note when it shows what was typed, and drops the note on the next input', async () => {
    await mountEntry()
    await enter('12,5')
    expect(noteText()).toBe('')
    await enter('1.234')
    expect(noteText()).toBe('Als 1234 gelesen.')
    await type('1.2345')
    expect(noteText()).toBe('')
  })

  it('leaves a stored number alone until it is edited', async () => {
    const { state } = await mountEntry(1234.5)
    expect(input().value).toBe('1234,5')
    await leave()
    expect(state.amount).toBe(1234.5)
    expect(noteText()).toBe('')
  })

  it('keeps unreadable text, says why and how to fix it, and refuses the save without sending it as empty', async () => {
    const { state, validation } = await mountEntry(5)
    await enter('abc')
    expect(input().value).toBe('abc')
    expect(state.amount).toBe(5)
    expect(input().getAttribute('aria-invalid')).toBe('true')
    expect(errorText()).toContain('Keine lesbare Zahl.')
    expect(errorText()).toContain('Lösung:')
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.amount).toContain('Keine lesbare Zahl.')
    expect(validation.holdsInput.value).toBe(true)
  })

  it('accepts again once the text is readable or the field is emptied', async () => {
    const { validation } = await mountEntry()
    await enter('12e')
    expect(validation.validateAll()).toBe(false)
    await enter('12')
    expect(errorText()).toBe('')
    expect(validation.validateAll()).toBe(true)
    await enter('x')
    await enter('')
    expect(errorText()).toBe('')
    expect(validation.validateAll()).toBe(true)
  })

  it('holds the text while it is being typed, before the field is left', async () => {
    const { validation } = await mountEntry(5)
    await type('1,2,')
    expect(validation.holdsInput.value).toBe(true)
    expect(errorText()).toBe('')
  })

  it.each([
    ['12345678901234567890', 'Zahl zu groß.'],
    ['0,12345678901234567890', 'Zu viele Stellen.'],
  ])('refuses %s instead of rounding it', async (typed, message) => {
    const { state, validation } = await mountEntry(1)
    await enter(typed)
    expect(input().value).toBe(typed)
    expect(state.amount).toBe(1)
    expect(errorText()).toContain(message)
    expect(validation.validateAll()).toBe(false)
  })

  it('drops unreadable text when the value changes underneath, as after an undo or a restored draft', async () => {
    const { state, validation } = await mountEntry(5)
    await enter('12e')
    state.amount = 7
    await nextTick()
    await nextTick()
    expect(input().value).toBe('7')
    expect(errorText()).toBe('')
    expect(validation.validateAll()).toBe(true)
  })

  it('shows a value that changes underneath a readable field', async () => {
    const { state } = await mountEntry(5)
    await enter('1.234')
    state.amount = 7.5
    await nextTick()
    expect(input().value).toBe('7,5')
    expect(noteText()).toBe('')
  })

  it('has its unreadable text back after it left the screen', async () => {
    const { validation, toggle } = await mountEntry(5)
    await enter('12e')
    await toggle()
    expect(validation.kept.texts()).toEqual([{ label: 'Amount', text: '12e' }])
    expect(validation.validateAll()).toBe(false)
    await toggle()
    expect(input().value).toBe('12e')
    expect(errorText()).toContain('Keine lesbare Zahl.')
  })

  it('drops the unreadable text when the changes are discarded', async () => {
    const { validation } = await mountEntry(5)
    await enter('abc')
    validation.kept.clear()
    await nextTick()
    expect(input().value).toBe('5')
    expect(errorText()).toBe('')
    expect(validation.validateAll()).toBe(true)
  })

  it('does not let Enter send the form while the text is unreadable', async () => {
    await mountEntry(5)
    await type('abc')
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    input().dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(true)
    expect(errorText()).toContain('Keine lesbare Zahl.')
  })

  it('is a spin button that tells value, text and bounds', async () => {
    const bounded = boundaryCast<SerializedField>({ ...meta, options: { min: 0, max: 100, integer: false } }, 'json')
    await mountEntry(2.5, 'de', bounded)
    expect(input().type).toBe('text')
    expect(input().getAttribute('aria-valuenow')).toBe('2.5')
    expect(input().getAttribute('aria-valuetext')).toBe('2,5')
    expect(input().getAttribute('aria-valuemin')).toBe('0')
    expect(input().getAttribute('aria-valuemax')).toBe('100')
  })

  it('steps with the arrow keys like a number input, within the bounds', async () => {
    const bounded = boundaryCast<SerializedField>({ ...meta, options: { min: 0, max: 3, integer: true } }, 'json')
    const { state } = await mountEntry(2, 'de', bounded)
    await press('ArrowUp')
    expect(state.amount).toBe(3)
    await press('ArrowUp')
    expect(state.amount).toBe(3)
    await press('ArrowDown')
    expect(state.amount).toBe(2)
    expect(input().value).toBe('2')
  })

  it('leaves unreadable text alone on the arrow keys and the step buttons', async () => {
    const bounded = boundaryCast<SerializedField>({ ...meta, options: { min: 0, max: 30, integer: true } }, 'json')
    const { state } = await mountEntry(2, 'de', bounded)
    await enter('abc')
    await press('ArrowUp')
    for (const button of document.body.querySelectorAll<HTMLButtonElement>('.ui-number-steps button')) button.click()
    await nextTick()
    expect(state.amount).toBe(2)
    expect(input().value).toBe('abc')
  })

  it('takes pasted text by the same rule', async () => {
    const { state } = await mountEntry()
    await enter(' 1\u202f234,5 ')
    expect(state.amount).toBe(1234.5)
  })

  it('does not judge what it reads: a value outside the bounds is stored as typed and refused by the check', async () => {
    const bounded = boundaryCast<SerializedField>({ ...meta, options: { min: 0, max: 10, integer: false } }, 'json')
    const { state, validation } = await mountEntry(null, 'de', bounded)
    await enter('1.000')
    expect(state.amount).toBe(1000)
    expect(validation.validateAll()).toBe(false)
  })

  it.each([
    ['too many decimal places', { decimals: 2 }, '1,239', 1.239, 'Darf höchstens 2 Nachkommastellen haben.'],
    ['a fraction', undefined, '1,5', 1.5, 'Muss eine ganze Zahl sein.'],
  ])('keeps %s as typed, and the check refuses it', async (_, options, typed, value, message) => {
    const { validation, state } = await mountEntry(
      null,
      'de',
      boundaryCast<SerializedField>({ ...meta, options }, 'json'),
    )
    await enter(typed)
    expect(input().value).toBe(typed)
    expect(state.amount).toBe(value)
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.amount).toBe(message)
  })
})

describe('a number field in a repeater row', () => {
  async function mountRows() {
    const state = reactive<Record<string, unknown>>({ items: [{ amount: 1 }, { amount: 2 }] })
    const form = await mountForm(
      FieldRepeater,
      () => ({
        field: boundaryCast<FieldDef>({ ...rows, label: 'Items' }, 'json'),
        name: 'Items',
        fieldKey: 'items',
        locale: 'en',
        modelValue: state.items,
        'onUpdate:modelValue': (next: unknown) => {
          state.items = next
        },
      }),
      { items: rows },
      state,
    )
    return { ...form, state }
  }

  it('marks the row, refuses the save and names the place of the row', async () => {
    const { validation, wrapper } = await mountRows()
    const second = [...document.body.querySelectorAll<HTMLInputElement>('input[role="spinbutton"]')][1]!
    await enter('abc', second)
    expect(wrapper.findAll('[data-row-invalid]')).toHaveLength(1)
    expect(validation.validateAll()).toBe(false)
    expect(validation.heldPlaces().map((place) => place.pointer)).toEqual(['/items/1/amount'])
  })
})

describe('a number field in a block', () => {
  it('marks the block and names the field with the cause', async () => {
    const def: SerializedBlock = { name: 'hero', label: 'Hero', fields: { amount: { ...meta, label: 'Amount' } } }
    const { validation } = await mountForm(
      BlockFields,
      () => ({ block: { id: 'b1', type: 'hero', props: { amount: 1 } }, def, locale: 'en' }),
      {},
      {},
    )
    await enter('abc')
    expect(errorText()).toContain('Keine lesbare Zahl.')
    expect(validation.holdsInput.value).toBe(true)
    expect(validation.kept.texts()).toEqual([{ label: 'Amount', text: 'abc' }])
  })
})

describe('a number field in a block that leaves the screen', () => {
  it('keeps its mark while away and once it is back', async () => {
    const def: SerializedBlock = { name: 'probe', label: 'Hero', fields: { amount: { ...meta, label: 'Amount' } } }
    const block = { id: 'b1', type: 'probe', props: { amount: 1 } }
    const { validation, toggle } = await mountForm(
      BlockFields,
      () => ({ block, def, locale: 'en' }),
      {},
      { body: [block] },
      'de',
      'body',
    )
    await enter('abc')
    validation.validateBlocksClientSide()
    const marks = validation.blockErrors.value.get('b1')
    expect(marks).toEqual([expect.objectContaining({ field: 'amount' })])

    await toggle()
    expect(validation.blockErrors.value.get('b1')).toEqual(marks)

    await toggle()
    expect(input().value).toBe('abc')
    expect(validation.blockErrors.value.get('b1')).toEqual(marks)
  })
})

describe('a number field whose text gives no number', () => {
  const typeByKey = async (text: string) => {
    for (let end = 1; end <= text.length; end += 1) await type(text.slice(0, end))
  }

  it.each(['12345678901234567890', '12 Etage'])(
    'holds the value from before the edit while %s is typed',
    async (text) => {
      const { state } = await mountEntry(7)
      await typeByKey(text)
      expect(state.amount).toBe(7)
      await leave()
      expect(state.amount).toBe(7)
      expect(input().value).toBe(text)
    },
  )

  it('takes the text back into the value once the language of the admin can read it', async () => {
    const { state } = await mountEntry(7)
    await type('1,234.5')
    useAdminLang().value = 'en'
    await new Promise((resolve) => setTimeout(resolve, 50))
    await leave()
    expect(state.amount).toBe(1234.5)
    expect(errorText()).toBe('')
  })

  it('names the range in the notation it reads', async () => {
    await mountEntry(null, 'de', boundaryCast<SerializedField>({ ...meta, options: { min: 0.5, max: 1.125 } }, 'json'))
    expect(document.body.querySelector('.ui-field')?.textContent).toContain('0,5 bis 1,125')
  })

  it('says the unit with the value', async () => {
    await mountEntry(5, 'de', boundaryCast<SerializedField>({ ...meta, options: { unit: 'kg' } }, 'json'))
    expect(input().getAttribute('aria-valuetext')).toBe('5 kg')
  })
})

describe("useNumberField in a field of a site's own", () => {
  const Own = defineComponent({
    props: { modelValue: { type: Number, default: null } },
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      const number = useNumberField({ fieldKey: () => 'amount', label: () => 'Amount', value: () => props.modelValue })
      return () =>
        h(
          UiField,
          { id: 'amount', label: 'Amount', error: number.error.value, note: number.note.value },
          {
            default: (f: Record<string, unknown>) =>
              h(UiNumberInput, {
                ...f,
                modelValue: props.modelValue,
                rejected: number.rejected.value,
                'onUpdate:modelValue': (next: unknown) => emit('update:modelValue', next),
                onReading: number.onReading,
              }),
          },
        )
    },
  })

  it('says why the text is no number, holds the save and keeps the text while the field is away', async () => {
    const state = reactive<{ amount: number | null }>({ amount: 5 })
    const { validation, toggle } = await mountForm(
      Own,
      () => ({
        modelValue: state.amount,
        'onUpdate:modelValue': (next: number | null) => {
          state.amount = next
        },
      }),
      { amount: meta },
      state,
    )
    await enter('12e')
    expect(errorText()).toContain('Keine lesbare Zahl.')
    await toggle()
    expect(validation.validateAll()).toBe(false)
    await toggle()
    expect(input().value).toBe('12e')
    expect(errorText()).toContain('Keine lesbare Zahl.')
    expect(state.amount).toBe(5)
  })
})
