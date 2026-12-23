import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref } from 'vue'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { editorFormContextKey } from '../../utils/editor-form-context'
import type { EditorFormContext } from '../../utils/editor-form-context'
import { revealInvalid } from '../../utils/reveal'
import { rowNotesKey } from '../../utils/row-notes'
import Repeater from './Repeater.vue'

const subFields: Record<string, FieldDef> = { label: { type: 'text' }, size: { type: 'number' } }
const field: FieldDef = { type: 'repeater', options: { fields: subFields } }
const rowsOf = (...labels: string[]) => labels.map((label) => ({ label, size: 1 }))
const FOUR = ['One', 'Two', 'Three', 'Four']
const label = (key: keyof typeof en, params: Record<string, string | number> = {}) => interpolate(en[key], params)

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
})

interface Options {
  field?: FieldDef
  rowErrors?: Record<number, unknown>
  provide?: Record<symbol, unknown>
}

async function mount(modelValue: Record<string, unknown>[], options: Options = {}) {
  const wrapper = await mountSuspended(Repeater, {
    attachTo: document.body,
    props: {
      field: options.field ?? field,
      name: 'Items',
      fieldKey: 'items',
      locale: 'en',
      modelValue,
      ...(options.rowErrors === undefined ? {} : { rowErrors: boundaryCast<never>(options.rowErrors, 'host') }),
    },
    global: { provide: options.provide ?? {} },
  })
  mounted = wrapper
  return wrapper
}

const toggles = (wrapper: VueWrapper) => wrapper.findAll('.ui-repeater__toggle')
const bodies = (wrapper: VueWrapper) => wrapper.findAll('.ui-repeater__body')
const shown = (wrapper: VueWrapper) => bodies(wrapper).map((body) => body.element instanceof HTMLElement && body.element.style.display !== 'none')
const titles = (wrapper: VueWrapper) => wrapper.findAll('.ui-repeater__title').map((title) => title.text())
const button = (wrapper: VueWrapper, name: string) => wrapper.get(`button[aria-label="${name}"]`)
const byText = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

describe('Repeater rows that collapse', () => {
  it('opens a list of three rows and collapses a longer one', async () => {
    const three = await mount(rowsOf('One', 'Two', 'Three'))
    expect(shown(three)).toEqual([true, true, true])
    three.unmount()

    const four = await mount(rowsOf(...FOUR))
    expect(shown(four)).toEqual([false, false, false, false])
    expect(toggles(four).map((toggle) => toggle.attributes('aria-expanded'))).toEqual(['false', 'false', 'false', 'false'])
  })

  it('opens and closes a row by a button that names its body, and keeps what was typed', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    const toggle = toggles(wrapper)[1]!
    expect(toggle.element.tagName).toBe('BUTTON')
    expect(toggle.attributes('aria-controls')).toBe(bodies(wrapper)[1]!.attributes('id'))

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(shown(wrapper)).toEqual([false, true, false, false])
    const input = bodies(wrapper)[1]!.get('input[type="text"]')
    await input.setValue('Changed')

    await toggle.trigger('click')
    expect(shown(wrapper)).toEqual([false, false, false, false])
    expect(bodies(wrapper)[1]!.get('input[type="text"]').element).toBe(input.element)
  })

  it('titles a row by its first text-like field, updated while typing, else by its position', async () => {
    const wrapper = await mount([{ label: 'One', size: 1 }, { label: '', size: 2 }])
    expect(titles(wrapper)).toEqual(['One', label('field.repeater.item_label', { n: 2 })])
    await bodies(wrapper)[1]!.get('input[type="text"]').setValue('Second')
    expect(titles(wrapper)).toEqual(['One', 'Second'])
  })

  it('shows the next filled field behind the title and numbers each row for a screen reader', async () => {
    const rule: FieldDef = { type: 'repeater', options: { fields: { from: { type: 'text' }, to: { type: 'text' }, link: { type: 'link' } } } }
    const wrapper = await mount([
      { from: '/old', to: '/new' },
      { from: '/shop', to: '', link: { type: 'external', url: 'https://example.com' } },
      { from: '', to: '' },
    ], { field: rule })
    expect(toggles(wrapper).map((toggle) => toggle.find('.ui-repeater__summary').exists() ? toggle.get('.ui-repeater__summary').text() : null))
      .toEqual(['/new', 'https://example.com', null])
    expect(toggles(wrapper)[0]!.text()).toContain(label('field.repeater.item_label', { n: 1 }))
    expect(titles(wrapper)).toEqual(['/old', '/shop', label('field.repeater.item_label', { n: 3 })])
    expect(toggles(wrapper)[2]!.text()).toBe(label('field.repeater.item_label', { n: 3 }))
  })

  it('offers to expand and collapse all rows from the fourth row on', async () => {
    const three = await mount(rowsOf('One', 'Two', 'Three'))
    expect(byText(three, en['field.repeater.expand_all'])).toBeUndefined()
    three.unmount()

    const wrapper = await mount(rowsOf(...FOUR))
    await byText(wrapper, en['field.repeater.expand_all'])!.trigger('click')
    expect(shown(wrapper)).toEqual([true, true, true, true])
    await byText(wrapper, en['field.repeater.collapse_all'])!.trigger('click')
    expect(shown(wrapper)).toEqual([false, false, false, false])
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it.each([
    ['added', async (wrapper: VueWrapper) => { await wrapper.get('.ui-repeater__add').trigger('click') }, 4],
    ['inserted', async (wrapper: VueWrapper) => { await button(wrapper, label('field.repeater.insert_label', { n: 2 })).trigger('click') }, 1],
    ['duplicated', async (wrapper: VueWrapper) => { await button(wrapper, label('field.repeater.duplicate_label', { n: 1 })).trigger('click') }, 1],
  ])('opens a row that was %s and puts the focus into it', async (_how, act, at) => {
    const wrapper = await mount(rowsOf(...FOUR))
    await act(wrapper)
    await nextTick()
    await nextTick()
    expect(shown(wrapper)).toEqual([0, 1, 2, 3, 4].map((i) => i === at))
    expect(document.activeElement).toBe(bodies(wrapper)[at]!.get('input[type="text"]').element)
  })

  it('keeps the state with the row when rows move or one is removed', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    await toggles(wrapper)[0]!.trigger('click')
    await button(wrapper, label('field.repeater.move_down', { n: 1 })).trigger('click')
    expect(titles(wrapper)).toEqual(['Two', 'One', 'Three', 'Four'])
    expect(shown(wrapper)).toEqual([false, true, false, false])
    await button(wrapper, label('field.repeater.remove_label', { n: 1 })).trigger('click')
    expect(shown(wrapper)).toEqual([true, false, false])
  })

  it('keeps the state with the rows when the value is replaced from outside', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    await toggles(wrapper)[0]!.trigger('click')
    const input = bodies(wrapper)[0]!.get('input[type="text"]').element
    await wrapper.setProps({ modelValue: rowsOf('Four', 'One', 'Two', 'Three') })
    expect(shown(wrapper)).toEqual([false, true, false, false])
    expect(bodies(wrapper)[1]!.get('input[type="text"]').element).toBe(input)
  })

  it('collapses a long list that arrives after the field was shown empty', async () => {
    const wrapper = await mount([])
    await wrapper.setProps({ modelValue: rowsOf(...FOUR) })
    expect(shown(wrapper)).toEqual([false, false, false, false])
  })

  it('opens the row an undo or redo changes, and no row when something else replaces the value', async () => {
    const restores = ref(0)
    const context = boundaryCast<EditorFormContext>({ markInvalid: vi.fn(), restores: computed(() => restores.value) }, 'host')
    const wrapper = await mount(rowsOf(...FOUR), { provide: { [editorFormContextKey as symbol]: context } })

    await wrapper.setProps({ modelValue: rowsOf('One', 'Two, stored', 'Three', 'Four') })
    expect(shown(wrapper)).toEqual([false, false, false, false])

    restores.value++
    await wrapper.setProps({ modelValue: rowsOf('One', 'Two', 'Three', 'Four') })
    expect(shown(wrapper)).toEqual([false, true, false, false])

    await toggles(wrapper)[1]!.trigger('click')
    restores.value++
    await wrapper.setProps({ modelValue: rowsOf('One', 'Two', 'Three', 'Four', 'Back again') })
    expect(shown(wrapper)).toEqual([false, false, false, false, true])
  })

  it('opens a row the refused save names and marks it in its header while it is collapsed', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    await wrapper.setProps({ rowErrors: { 2: { fields: { label: 'Not allowed here.' } } } })
    expect(shown(wrapper)).toEqual([false, false, true, false])

    await toggles(wrapper)[2]!.trigger('click')
    const header = toggles(wrapper)[2]!
    expect(header.text()).toContain(en['field.repeater.row_error'])
    expect(header.find('.ui-icon[data-icon="circle-x"], svg').exists()).toBe(true)
    expect(toggles(wrapper)[0]!.text()).not.toContain(en['field.repeater.row_error'])

    revealInvalid(document.body)
    await nextTick()
    expect(shown(wrapper)).toEqual([false, false, true, false])
  })

  it('marks and opens a row that holds input a save cannot take', async () => {
    const jsonField: FieldDef = { type: 'repeater', options: { fields: { meta: { type: 'json' } } } }
    const context = boundaryCast<EditorFormContext>({ markInvalid: vi.fn() }, 'host')
    const wrapper = await mount([{ meta: 1 }, { meta: 2 }, { meta: 3 }, { meta: 4 }], { field: jsonField, provide: { [editorFormContextKey as symbol]: context } })
    await toggles(wrapper)[3]!.trigger('click')
    await bodies(wrapper)[3]!.get('textarea').setValue('{')
    await toggles(wrapper)[3]!.trigger('click')
    expect(toggles(wrapper)[3]!.text()).toContain(en['field.repeater.row_error'])

    revealInvalid(document.body)
    await nextTick()
    expect(shown(wrapper)).toEqual([false, false, false, true])
  })

  it('opens every row around an error in a nested list', async () => {
    const nested: FieldDef = { type: 'repeater', options: { fields: { name: { type: 'text' }, links: { type: 'repeater', options: { fields: { title: { type: 'text' } } } } } } }
    const value = FOUR.map((name) => ({ name, links: FOUR.map((title) => ({ title })) }))
    const wrapper = await mount(value, { field: nested })
    await wrapper.setProps({ rowErrors: { 1: { fields: { links: { rows: { 2: { fields: { title: 'Missing.' } } } } } } } })
    await nextTick()
    const open = wrapper.findAll('.ui-repeater__toggle[aria-expanded="true"]').map((toggle) => toggle.get('.ui-repeater__title').text())
    expect(open).toEqual(['Two', 'Three'])
  })

  it('marks a collapsed row that carries a note', async () => {
    const notes = ref({ items: { 1: { text: 'Matches a live page', field: 'label' } } })
    const wrapper = await mount(rowsOf(...FOUR), { provide: { [rowNotesKey as symbol]: notes } })
    expect(toggles(wrapper)[1]!.text()).toContain(en['field.repeater.row_note'])
    expect(toggles(wrapper)[0]!.text()).not.toContain(en['field.repeater.row_note'])
  })

  it('collapses rows that can only be read', async () => {
    const wrapper = await mount(rowsOf(...FOUR), { provide: { [viewOnlyKey as symbol]: ref(true) } })
    expect(shown(wrapper)).toEqual([false, false, false, false])
    await toggles(wrapper)[0]!.trigger('click')
    expect(shown(wrapper)).toEqual([true, false, false, false])
    expect(byText(wrapper, en['field.repeater.expand_all'])).toBeDefined()
  })
})
