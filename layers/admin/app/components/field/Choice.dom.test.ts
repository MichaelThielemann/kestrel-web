import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { h, provide, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { viewOnlyKey } from '../../composables/useViewOnly'
import { chooseOption, selectOptionLabels } from '../../utils/__fixtures__/select'
import { besides } from '../../utils/row-errors'
import { causeAndFix, validationText } from '../../utils/validation-text'
import FieldChoice from './Choice.vue'

const choices = [
  { label: 'Red', value: 'red' },
  { label: 'Green', value: 'green' },
  { label: 'Blue', value: 'blue' },
]
const say = (key: string) => interpolate(en[boundaryCast<keyof typeof en>(key, 'json')])

function field(options: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>({ type: 'choice', required: false, options: { choices, ...options } }, 'json')
}

async function mountChoice(options: Record<string, unknown>, modelValue: unknown, extra: Record<string, unknown> = {}) {
  const updates: unknown[] = []
  const wrapper = await mountSuspended(FieldChoice, {
    props: {
      field: field(options),
      name: 'Colours',
      locale: 'en',
      modelValue,
      'onUpdate:modelValue': (v: unknown) => updates.push(v),
      ...extra,
    },
    attachTo: document.body,
    global: { provide: { [viewOnlyKey as symbol]: ref(extra.viewOnly === true) } },
  })
  return { wrapper, updates }
}

describe('field/Choice as a select', () => {
  it('shows the same placeholder in a required and in an optional field without a value', async () => {
    const shown = async (required: boolean) => {
      const { wrapper } = await mountChoice({}, null, {
        field: boundaryCast<FieldDef>({ type: 'choice', required, options: { choices } }, 'json'),
      })
      const text = wrapper.get('[role="combobox"]').text()
      wrapper.unmount()
      return text
    }
    expect(await shown(true)).toBe(en['field.choice.placeholder'])
    expect(await shown(false)).toBe(en['field.choice.placeholder'])
  })
})

describe('field/Choice sortable', () => {
  it('lists the chosen values in their stored order, numbered, with the unchosen ones to add', async () => {
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red'])
    expect(wrapper.findAll('.ui-sort-row__label').map((n) => n.text())).toEqual(['Blue', 'Red'])
    expect(wrapper.findAll('.ui-sort-row__pos').map((n) => n.text())).toEqual(['1', '2'])
    expect(await selectOptionLabels(wrapper.get('[role="combobox"]').element)).toEqual(['Green'])
    expect(wrapper.find('input[type="checkbox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('moves a value with the arrow buttons and stores the new order', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red', 'green'])
    await wrapper.get('li[data-key="green"] [data-sort="up"]').trigger('click')
    expect(updates.at(-1)).toEqual(['blue', 'green', 'red'])
    wrapper.unmount()
  })

  it('moves a value by pointer drag and stores the new order', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red', 'green'])
    const rows = wrapper.findAll('li')
    rows.forEach((row, i) => {
      row.element.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: i * 40, width: 200, height: 34 })
    })
    const grip = rows[2]!.get('[data-sort="grip"]')
    await grip.trigger('pointerdown', { pointerId: 3, clientY: 90 })
    await grip.trigger('pointermove', { pointerId: 3, clientY: 5 })
    await grip.trigger('pointerup', { pointerId: 3, clientY: 5 })
    expect(updates.at(-1)).toEqual(['green', 'blue', 'red'])
    wrapper.unmount()
  })

  it('adds a value at the end and removes one, keeping the rest in order', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red'])
    await chooseOption(wrapper.get('[role="combobox"]').element, 'Green')
    expect(updates.at(-1)).toEqual(['blue', 'red', 'green'])
    await wrapper.get('li[data-key="blue"] [data-sort="remove"]').trigger('click')
    expect(updates.at(-1)).toEqual(['red'])
    wrapper.unmount()
  })

  it('keeps a stored value that is no longer a choice visible, so it can be removed', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, sortable: true }, ['red', 'purple'])
    expect(wrapper.findAll('.ui-sort-row__label').map((n) => n.text())).toEqual(['Red', 'purple'])
    await wrapper.get('li[data-key="purple"] [data-sort="remove"]').trigger('click')
    expect(updates.at(-1)).toEqual(['red'])
    wrapper.unmount()
  })

  it('names the add control after the field', async () => {
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, [])
    expect(wrapper.get('[role="combobox"]').attributes('aria-label')).toBe(
      en['field.choice.addTo'].replace('{name}', 'Colours'),
    )
    expect(wrapper.findAll('li')).toHaveLength(0)
    wrapper.unmount()
  })

  it('lists a stored value that is no longer a choice under its raw value, so the editor can remove it', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, sortable: true }, ['red', 'fax'])
    expect(wrapper.findAll('.ui-sort-row__label').map((n) => n.text())).toEqual(['Red', 'fax'])
    expect(wrapper.find('li[data-key="fax"] .ui-sort-row__warning').exists()).toBe(true)
    expect(wrapper.get('li[data-key="fax"]').text()).toContain(en['field.choice.unavailable'])
    expect(wrapper.find('li[data-key="red"] .ui-sort-row__warning').exists()).toBe(false)
    await wrapper.get('li[data-key="fax"] [data-sort="remove"]').trigger('click')
    expect(updates.at(-1)).toEqual(['red'])
    wrapper.unmount()
  })

  it('keeps the error on the list when every value is chosen and no add control is left', async () => {
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['red', 'green', 'blue'], {
      error: 'Pick fewer',
    })
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    const list = wrapper.get('ul')
    expect(list.attributes('aria-invalid')).toBe('true')
    const described = list.attributes('aria-describedby') ?? ''
    expect(described).not.toBe('')
    expect(
      described
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' '),
    ).toContain('Pick fewer')
    wrapper.unmount()
  })

  it('marks the entry that is no longer a choice, before a save too, and the add control for any other error', async () => {
    const marksOf = (wrapper: Awaited<ReturnType<typeof mountChoice>>['wrapper']) =>
      wrapper.findAll('li').map((row) => row.classes().filter((name) => name === 'is-invalid' || name === 'is-warning'))
    const added = (wrapper: Awaited<ReturnType<typeof mountChoice>>['wrapper']) =>
      wrapper.get('[role="combobox"]').attributes('aria-invalid')
    for (const [error, mark, invalid] of [
      [undefined, 'is-warning', undefined],
      [en['validation.invalidSelections'], 'is-invalid', undefined],
      [validationText(say, 'en', { key: 'validation.invalidSelection' }), 'is-invalid', undefined],
      ['Pick more', 'is-warning', 'true'],
    ] as const) {
      const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['red', 'fax'], { error })
      expect(marksOf(wrapper)).toEqual([[], [mark]])
      expect(added(wrapper)).toBe(invalid)
      expect(wrapper.find('.ui-sort-list--marked').exists()).toBe(false)
      wrapper.unmount()
    }
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['red', 'green', 'blue'], {
      error: 'Pick fewer',
    })
    expect(wrapper.find('.ui-sort-list--marked').exists()).toBe(true)
    wrapper.unmount()
  })

  it('draws no frame of a warning around the options while the largest number is chosen, but around too many', async () => {
    const at = async (display: string | undefined, value: string[]) => {
      const { wrapper } = await mountChoice(
        { multiple: true, max: 2, ...(display === undefined ? {} : { display }) },
        value,
        value.length > 2 ? { gap: 'Too many' } : {},
      )
      const marked = wrapper.get('.ui-btngroup, .ui-checkbox-group').classes().includes('is-warning')
      wrapper.unmount()
      return marked
    }
    for (const display of [undefined, 'buttons']) {
      expect(await at(display, ['red', 'green'])).toBe(false)
      expect(await at(display, ['red', 'green', 'blue'])).toBe(true)
    }
  })

  it('keeps the controls in place and locks them while the field is disabled', async () => {
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red'], { disabled: true })
    for (const control of ['[data-sort="grip"]', '[data-sort="remove"]', '[role="combobox"]']) {
      expect(wrapper.get(control).attributes('disabled')).toBeDefined()
    }
    wrapper.unmount()
  })

  it('shows the order without controls in the read-only view', async () => {
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red'], {
      disabled: true,
      viewOnly: true,
    })
    expect(wrapper.html()).toContain('Blue')
    expect(wrapper.html()).toContain('Red')
    expect(wrapper.find('[data-sort="grip"]').exists()).toBe(false)
    expect(wrapper.find('[data-sort="remove"]').exists()).toBe(false)
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says in the read-only view too that the value breaks a bound', async () => {
    const { wrapper } = await mountChoice({ multiple: true }, ['blue', 'red'], {
      disabled: true,
      viewOnly: true,
      gap: 'Two are chosen, one is allowed.',
    })
    expect(wrapper.get('.ui-fieldset__warning').text()).toBe('Two are chosen, one is allowed.')
    wrapper.unmount()
  })

  it('keeps the checkboxes of a multiple choice without sortable', async () => {
    const { wrapper } = await mountChoice({ multiple: true }, ['blue'])
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(3)
    expect(wrapper.find('.ui-sort-list').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ignores sortable on a single choice and keeps the select', async () => {
    const { wrapper } = await mountChoice({ sortable: true }, 'red')
    expect(wrapper.find('.ui-sort-list').exists()).toBe(false)
    expect(wrapper.get('[role="combobox"]').text()).toBe('Red')
    wrapper.unmount()
  })

  it('shows the stored order to a reader who may not write', async () => {
    const Host = {
      setup() {
        provide(viewOnlyKey, ref(true))
        return () =>
          h(FieldChoice, {
            field: field({ multiple: true, sortable: true }),
            name: 'Colours',
            locale: 'en',
            modelValue: ['blue', 'green', 'red'],
          })
      },
    }
    const wrapper = await mountSuspended(Host)
    expect(wrapper.findAll('.ui-value-chips li').map((li) => li.text())).toEqual(['Blue', 'Green', 'Red'])
    expect(wrapper.find('[data-sort="grip"]').exists()).toBe(false)
  })
})

describe('field/Choice with a maximum', () => {
  it('counts the chosen values against the maximum and stops offering more at the limit, saying why', async () => {
    const { wrapper } = await mountChoice({ multiple: true, max: 2 }, ['red', 'green'])
    expect(wrapper.text()).toContain('2 of 2 options')
    expect(wrapper.text()).toContain('Limit reached: at most 2 options')
    const boxes = wrapper.findAll('input[type="checkbox"]')
    expect(boxes.map((box) => box.attributes('disabled') !== undefined)).toEqual([false, false, true])
    wrapper.unmount()
  })

  it('keeps the values below the limit pickable', async () => {
    const { wrapper } = await mountChoice({ multiple: true, max: 2 }, ['red'])
    expect(wrapper.text()).toContain('1 of 2 options')
    expect(wrapper.text()).not.toContain('Limit reached')
    expect(wrapper.findAll('input[type="checkbox"]').every((box) => box.attributes('disabled') === undefined)).toBe(
      true,
    )
    wrapper.unmount()
  })

  it('names stored values above the limit and what to do, and lets the editor remove them', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, max: 1, sortable: true }, ['red', 'green'], {
      gap: '2 options are chosen, more than the 1 allowed.\nFix: Remove options.',
    })
    expect(wrapper.get('.ui-fieldset__warning .ui-message-lines__message').text()).toBe(
      '2 options are chosen, more than the 1 allowed.',
    )
    expect(wrapper.get('.ui-fieldset__warning .fix-line').text()).toBe('Fix: Remove options.')
    expect(wrapper.get('.ui-fieldset__counter').classes()).toContain('ui-fieldset__counter--warning')
    await wrapper.get('li[data-key="green"] [data-sort="remove"]').trigger('click')
    expect(updates.at(-1)).toEqual(['red'])
    wrapper.unmount()
  })

  it('does not add a value past the limit in the sortable list', async () => {
    const { wrapper } = await mountChoice({ multiple: true, max: 1, sortable: true }, ['red'])
    expect(
      wrapper.get('[role="combobox"]').attributes('disabled') ??
        wrapper.get('[role="combobox"]').attributes('aria-disabled'),
    ).toBeDefined()
    wrapper.unmount()
  })
})

describe('field/Choice with a stored value that is no choice', () => {
  const gone = en['field.choice.unavailable']
  const kinds = [
    ['checkboxes', { multiple: true }, ['red', 'fax']],
    ['pills', { multiple: true, display: 'buttons' }, ['red', 'fax']],
    ['rows', { multiple: true, sortable: true }, ['red', 'fax']],
    ['a dropdown', {}, 'fax'],
    ['buttons', { display: 'buttons' }, 'fax'],
  ] as const
  const lists = [
    ['checkboxes', {}, 'input'],
    ['pills', { display: 'buttons' }, '.ui-btngroup button'],
    ['rows', { sortable: true }, '[data-sort="remove"]'],
  ] as const
  const keyOf = (value: unknown) =>
    typeof value === 'string' ? 'validation.invalidSelection' : 'validation.invalidSelections'
  const nameOf = (control: Element | null) =>
    (control?.closest('label, button:not([data-sort]), li')?.textContent ?? '').replace(gone, '').trim()

  async function mountBound(options: Record<string, unknown>, value: unknown) {
    const held = ref<unknown>(value)
    const wrapper = await mountSuspended(
      {
        setup: () => () =>
          h(FieldChoice, {
            field: field(options),
            name: 'Colours',
            locale: 'en',
            modelValue: held.value,
            'onUpdate:modelValue': (next: unknown) => {
              held.value = next
            },
          }),
      },
      { attachTo: document.body },
    )
    const press = async (control: string, at: number) => {
      const found = wrapper.findAll(control).at(at)!
      if (found.element instanceof HTMLElement) found.element.focus()
      await found.trigger('click')
      await flushPromises()
    }
    return { wrapper, held, press }
  }

  it.each(kinds)(
    'shows it in %s as chosen, with a mark that is spoken and no words next to it',
    async (_name, options, value) => {
      const { wrapper } = await mountChoice(options, value)
      const marks = wrapper.findAll('.ui-warning-mark')
      expect(marks.map((mark) => mark.text())).toEqual([gone])
      expect(marks[0]?.find('.ui-warning-mark__text').exists()).toBe(true)
      expect(marks[0]?.element.closest('label, button, li')?.textContent).toContain('fax')
      expect(wrapper.find('.ui-badge').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it.each(kinds)(
    'names cause and fix under %s before a save, in the tone of a warning, and as an error after a refused one',
    async (_name, options, value) => {
      const key = keyOf(value)
      for (const error of [
        undefined,
        validationText(say, 'en', { key }),
        validationText(say, 'en', { key: 'validation.invalidSelection' }),
        en['validation.invalidFormat'],
        en['validation.refused'],
      ]) {
        const { wrapper } = await mountChoice(options, value, { error })
        const [shown, other] = error === undefined ? ['warning', 'error'] : ['error', 'warning']
        const line = wrapper.get(`.ui-field__${shown}, .ui-fieldset__${shown}`)
        expect(line.get('.ui-message-lines__message').text()).toBe(en[key])
        expect(line.text()).toContain(`${en['fix.label']}: ${en[`${key}.fix`]}`)
        expect(wrapper.find(`.ui-field__${other}, .ui-fieldset__${other}`).exists()).toBe(false)
        expect(wrapper.find(error === undefined ? '.is-warning' : '[aria-invalid="true"], .is-invalid').exists()).toBe(
          true,
        )
        wrapper.unmount()
      }
    },
  )

  it('names the way out that fits: take values out of a list, choose another one otherwise', () => {
    expect(en['validation.invalidSelections.fix']).toContain(gone)
    expect(en['validation.invalidSelection.fix']).not.toContain(gone)
  })

  it('says it even while the largest number is chosen, and beside it that there are too many values', async () => {
    const many = { cause: '2 options are chosen, more than the 1 allowed.', fix: 'Remove options.' }
    const isGone = { cause: en['validation.invalidSelections'], fix: en['validation.invalidSelections.fix'] }
    for (const [max, gap, said, counted] of [
      [2, undefined, [isGone], false],
      [1, causeAndFix(say, many.cause, many.fix), [isGone, many], true],
    ] as const) {
      const { wrapper } = await mountChoice({ multiple: true, max }, ['red', 'fax'], { gap })
      expect(wrapper.get('.ui-fieldset__warning .ui-message-lines__message').text()).toBe(
        said.map(({ cause }) => cause).join(' '),
      )
      expect(wrapper.get('.ui-fieldset__warning .fix-line').text()).toBe(`Fix: ${said.map(({ fix }) => fix).join(' ')}`)
      expect(wrapper.get('.ui-checkbox-group').classes()).toContain('is-warning')
      expect(wrapper.find('.ui-fieldset__counter--warning').exists()).toBe(counted)
      wrapper.unmount()
    }
  })

  it('leaves the control that adds a value unmarked, the row carries the mark, unless the list is too short as well', async () => {
    const options = { multiple: true, sortable: true, min: 3 }
    const isGone = validationText(say, 'en', { key: 'validation.invalidSelections' })
    for (const [gap, error] of [
      [undefined, undefined],
      ['Too few.', undefined],
      [undefined, isGone],
      [undefined, besides(isGone, 'Too few.')],
    ]) {
      const { wrapper } = await mountChoice(options, ['red', 'fax'], { gap, error })
      const add = wrapper.get('[role="combobox"]')
      expect(add.classes().includes('is-warning')).toBe(gap !== undefined)
      expect(add.attributes('aria-invalid') === 'true').toBe(error?.includes('Too few.') ?? false)
      expect(wrapper.get('li[data-key="fax"]').classes()).toContain(error === undefined ? 'is-warning' : 'is-invalid')
      wrapper.unmount()
    }
  })

  it.each(lists)('counts it among the chosen and the shown %s', async (_name, options) => {
    const { wrapper } = await mountChoice({ multiple: true, ...options }, ['red', 'fax'])
    expect(wrapper.get('.ui-fieldset__counter').text()).toBe('2 of 4')
    wrapper.unmount()
  })

  it.each([lists[0], lists[1]])(
    'drops it from the %s once it is taken out, moves the focus to the neighbour and says so',
    async (_name, options, control) => {
      const { wrapper, held, press } = await mountBound({ multiple: true, ...options }, ['red', 'fax', 'post'])
      const names = () => wrapper.findAll(control).map((found) => nameOf(found.element))
      expect(names()).toEqual(['Red', 'Green', 'Blue', 'fax', 'post'])
      await press(control, 3)
      expect(held.value).toEqual(['red', 'post'])
      expect(names()).toEqual(['Red', 'Green', 'Blue', 'post'])
      expect(nameOf(document.activeElement)).toBe('post')
      expect(wrapper.get('[role="status"]').text()).toBe('fax removed')
      await press(control, 3)
      expect(nameOf(document.activeElement)).toBe('Blue')
      expect(wrapper.get('[role="status"]').text()).toBe('post removed')
      wrapper.unmount()
    },
  )

  it('moves the focus past options the largest number has locked', async () => {
    const { wrapper, press } = await mountBound({ multiple: true, max: 1 }, ['red', 'fax'])
    await press('input', 3)
    expect(nameOf(document.activeElement)).toBe('Red')
    wrapper.unmount()
  })

  it('keeps the focus on the button that takes its place in a single choice', async () => {
    const { wrapper, held, press } = await mountBound({ display: 'buttons' }, 'fax')
    await press('.ui-btngroup button', 1)
    expect(held.value).toBe('green')
    expect(wrapper.findAll('.ui-btngroup button').map((button) => button.text())).toEqual(['Red', 'Green', 'Blue'])
    expect(nameOf(document.activeElement)).toBe('Green')
    wrapper.unmount()
  })

  it('drops it from a dropdown once another option is chosen', async () => {
    const { wrapper, held } = await mountBound({}, 'fax')
    expect(wrapper.get('[role="combobox"]').text()).toContain('fax')
    await chooseOption(wrapper.get('[role="combobox"]').element, 'Green')
    await flushPromises()
    expect(held.value).toBe('green')
    expect(wrapper.get('[role="combobox"]').text()).toBe('Green')
    expect(wrapper.find('.ui-warning-mark').exists()).toBe(false)
    wrapper.unmount()
  })

  it.each(kinds)(
    'marks it for a reader who may not write as well, naming the cause alone (%s)',
    async (_name, options, value) => {
      const { wrapper } = await mountChoice(options, value, { disabled: true, viewOnly: true })
      expect(wrapper.get('.ui-field__warning, .ui-fieldset__warning').text()).toBe(en[keyOf(value)])
      if (typeof value === 'string') expect(wrapper.get('input').classes()).toContain('is-warning')
      else {
        expect(wrapper.findAll('.ui-value-chips li').map((chip) => chip.text().replace(gone, '').trim())).toEqual([
          'Red',
          'fax',
        ])
        expect(wrapper.findAll('.ui-warning-mark')).toHaveLength(1)
        expect(wrapper.get('.ui-value-chips').classes()).toContain('is-warning')
      }
      wrapper.unmount()
    },
  )

  it.each(lists)(
    'shows a value stored in place of the list as one of the %s, and stores an empty list once it is taken out',
    async (_name, options, control) => {
      for (const [value, name] of [
        ['red', 'red'],
        [3, '3'],
        [{}, en['field.choice.unreadable']],
        ['', en['editor.conflictValueEmpty']],
      ] as const) {
        const { wrapper, held, press } = await mountBound({ multiple: true, ...options }, value)
        const marks = wrapper.findAll('.ui-warning-mark')
        expect(marks).toHaveLength(1)
        expect(nameOf(marks[0]!.element)).toContain(name)
        expect(held.value).toEqual(value)
        await press(control, -1)
        expect(held.value, JSON.stringify(value)).toEqual([])
        expect(wrapper.find('.ui-warning-mark').exists()).toBe(false)
        wrapper.unmount()
      }
    },
  )

  it('keeps what is no text in a list as it is stored while another option is chosen', async () => {
    const { wrapper, held, press } = await mountBound({ multiple: true }, ['red', 3, { a: 1 }])
    await press('input', 1)
    expect(held.value).toEqual(['red', 3, { a: 1 }, 'green'])
    wrapper.unmount()
  })

  it.each([
    ['a dropdown', {}],
    ['buttons', { display: 'buttons' }],
  ])('shows a value that is no text, or an empty one, in %s', async (_name, options) => {
    for (const [value, name] of [
      [['red'], en['field.choice.unreadable']],
      ['', en['editor.conflictValueEmpty']],
    ] as const) {
      const { wrapper } = await mountChoice(options, value)
      expect(wrapper.findAll('.ui-warning-mark')).toHaveLength(1)
      expect(wrapper.text()).toContain(name)
      expect(wrapper.text()).toContain(en['validation.invalidSelection'])
      wrapper.unmount()
    }
  })

  it.each(lists)(
    'shows a value stored twice once among the %s, and takes both out together',
    async (_name, options, control) => {
      const { wrapper, held, press } = await mountBound({ multiple: true, ...options }, ['fax', 'red', 'fax'])
      expect(wrapper.findAll('.ui-warning-mark')).toHaveLength(1)
      await press(control, control === '[data-sort="remove"]' ? 0 : -1)
      expect(held.value).toEqual(['red'])
      wrapper.unmount()
    },
  )

  it('leaves a field alone whose values are all choices', async () => {
    for (const [options, value] of [
      [{ multiple: true }, ['red']],
      [{}, 'red'],
      [{}, null],
    ] as const) {
      const { wrapper } = await mountChoice(options, value)
      expect(wrapper.find('.ui-field__warning, .ui-fieldset__warning, .is-warning, .ui-warning-mark').exists()).toBe(
        false,
      )
      wrapper.unmount()
    }
  })
})
