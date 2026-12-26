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
import { validationText } from '../../utils/validation-text'
import FieldChoice from './Choice.vue'

const choices = [{ label: 'Red', value: 'red' }, { label: 'Green', value: 'green' }, { label: 'Blue', value: 'blue' }]

function field(options: Record<string, unknown>): FieldDef {
  return boundaryCast<FieldDef>({ type: 'choice', required: false, options: { choices, ...options } }, 'json')
}

async function mountChoice(options: Record<string, unknown>, modelValue: string | string[] | null, extra: Record<string, unknown> = {}) {
  const updates: unknown[] = []
  const wrapper = await mountSuspended(FieldChoice, {
    props: { field: field(options), name: 'Colours', locale: 'en', modelValue, 'onUpdate:modelValue': (v: unknown) => updates.push(v), ...extra },
    attachTo: document.body,
    global: { provide: { [viewOnlyKey as symbol]: ref(extra.viewOnly === true) } },
  })
  return { wrapper, updates }
}

describe('field/Choice as a select', () => {
  it('shows the same placeholder in a required and in an optional field without a value', async () => {
    const shown = async (required: boolean) => {
      const { wrapper } = await mountChoice({}, null, { field: boundaryCast<FieldDef>({ type: 'choice', required, options: { choices } }, 'json') })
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
    expect(wrapper.get('[role="combobox"]').attributes('aria-label')).toBe(en['field.choice.addTo'].replace('{name}', 'Colours'))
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

  it.each([['checkboxes', undefined, '.ui-checkbox-group'], ['buttons', 'buttons', '.ui-btngroup']])('shows a stored value that is no longer a choice as a chosen one among the %s, gone once it is taken out, with the focus on the option before', async (_name, display, group) => {
    const { wrapper, updates } = await mountChoice({ multiple: true, display }, ['red', 'fax'])
    const options = () => wrapper.findAll(`${group} button, ${group} input`)
    expect(options()).toHaveLength(4)
    expect(wrapper.get(group).text()).toMatch(new RegExp(`Blue\\s*fax\\s*${en['field.choice.unavailable']}$`))
    const gone = options().at(-1)
    if (gone?.element instanceof HTMLElement) gone.element.focus()
    await gone?.trigger('click')
    expect(updates.at(-1)).toEqual(['red'])
    await wrapper.setProps({ modelValue: ['red'] })
    await flushPromises()
    expect(options()).toHaveLength(3)
    expect(document.activeElement).toBe(options().at(-1)?.element)
    wrapper.unmount()
  })

  it.each([[{ multiple: true }], [{ multiple: true, display: 'buttons' }], [{ multiple: true, sortable: true }], [{}]])('names cause and fix of a value that is not one of the options, on a line each (%j)', async (options) => {
    const { wrapper } = await mountChoice(options, null, { error: validationText((key) => interpolate(en[boundaryCast<keyof typeof en>(key, 'json')]), 'en', { key: 'validation.invalidSelection' }) })
    const error = wrapper.get('.ui-field__error, .ui-fieldset__error')
    expect(error.get('.ui-message-lines__message').text()).toBe(en['validation.invalidSelection'])
    expect(error.text()).toContain(`${en['fix.label']}: ${en['validation.invalidSelection.fix']}`)
    wrapper.unmount()
  })

  it('keeps the error on the list when every value is chosen and no add control is left', async () => {
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['red', 'green', 'blue'], { error: 'Pick fewer' })
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
    const list = wrapper.get('ul')
    expect(list.attributes('aria-invalid')).toBe('true')
    const described = list.attributes('aria-describedby') ?? ''
    expect(described).not.toBe('')
    expect(described.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).toContain('Pick fewer')
    wrapper.unmount()
  })

  it('marks the entry that is no longer a choice, before a save too, and the add control for any other error', async () => {
    const marksOf = (wrapper: Awaited<ReturnType<typeof mountChoice>>['wrapper']) => wrapper.findAll('li').map((row) => row.classes().filter((name) => name === 'is-invalid' || name === 'is-warning'))
    const added = (wrapper: Awaited<ReturnType<typeof mountChoice>>['wrapper']) => wrapper.get('[role="combobox"]').attributes('aria-invalid')
    for (const [error, mark, invalid] of [[undefined, 'is-warning', undefined], [en['validation.invalidSelection'], 'is-invalid', undefined], [en['validation.allowedValue'], 'is-invalid', undefined], ['Pick more', 'is-warning', 'true']] as const) {
      const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['red', 'fax'], { error })
      expect(marksOf(wrapper)).toEqual([[], [mark]])
      expect(added(wrapper)).toBe(invalid)
      expect(wrapper.find('.ui-sort-list--marked').exists()).toBe(false)
      wrapper.unmount()
    }
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['red', 'green', 'blue'], { error: 'Pick fewer' })
    expect(wrapper.find('.ui-sort-list--marked').exists()).toBe(true)
    wrapper.unmount()
  })

  it('draws no frame of a warning around the options while the largest number is chosen, but around too many', async () => {
    const at = async (display: string | undefined, value: string[]) => {
      const { wrapper } = await mountChoice({ multiple: true, max: 2, ...(display === undefined ? {} : { display }) }, value)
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
    const { wrapper } = await mountChoice({ multiple: true, sortable: true }, ['blue', 'red'], { disabled: true, viewOnly: true })
    expect(wrapper.html()).toContain('Blue')
    expect(wrapper.html()).toContain('Red')
    expect(wrapper.find('[data-sort="grip"]').exists()).toBe(false)
    expect(wrapper.find('[data-sort="remove"]').exists()).toBe(false)
    expect(wrapper.find('[role="combobox"]').exists()).toBe(false)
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
        return () => h(FieldChoice, { field: field({ multiple: true, sortable: true }), name: 'Colours', locale: 'en', modelValue: ['blue', 'green', 'red'] })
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
    expect(wrapper.findAll('input[type="checkbox"]').every((box) => box.attributes('disabled') === undefined)).toBe(true)
    wrapper.unmount()
  })

  it('names stored values above the limit and what to do, and lets the editor remove them', async () => {
    const { wrapper, updates } = await mountChoice({ multiple: true, max: 1, sortable: true }, ['red', 'green'])
    expect(wrapper.text()).toContain('2 options are chosen, more than the 1 allowed. Remove options to save.')
    await wrapper.get('li[data-key="green"] [data-sort="remove"]').trigger('click')
    expect(updates.at(-1)).toEqual(['red'])
    wrapper.unmount()
  })

  it('does not add a value past the limit in the sortable list', async () => {
    const { wrapper } = await mountChoice({ multiple: true, max: 1, sortable: true }, ['red'])
    expect(wrapper.get('[role="combobox"]').attributes('disabled') ?? wrapper.get('[role="combobox"]').attributes('aria-disabled')).toBeDefined()
    wrapper.unmount()
  })
})
