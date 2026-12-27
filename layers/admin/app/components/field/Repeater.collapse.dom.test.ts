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
import { rowMemoryKey } from '../../utils/row-memory'
import { useToast } from '../../composables/useToast'
import Repeater from './Repeater.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

const subFields: Record<string, FieldDef> = { label: { type: 'text' }, size: { type: 'number' } }
const field: FieldDef = { type: 'repeater', options: { fields: subFields } }
const rowsOf = (...labels: string[]) => labels.map((label) => ({ label, size: 1 }))
const FOUR = ['One', 'Two', 'Three', 'Four']
const label = (key: keyof typeof en, params: Record<string, string | number> = {}) => interpolate(en[key], params)

let mounted: VueWrapper | null = null
afterEach(() => {
  useToast().clear()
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

describe('a new row whose first field is rich text', () => {
  it('puts the focus in the text, not on the toolbar', async () => {
    const rich: FieldDef = { type: 'repeater', options: { fields: { text: { type: 'richtext' } } } }
    const wrapper = await mount([], { field: rich })
    await wrapper.get('.ui-repeater__add').trigger('click')
    await wrapper.setProps({ modelValue: [{ text: '' }] })

    await vi.waitFor(() => expect(document.activeElement?.getAttribute('contenteditable')).toBe('true'))
  })
})

const toggles = (wrapper: VueWrapper) => wrapper.findAll('.ui-repeater__toggle')
const bodies = (wrapper: VueWrapper) => wrapper.findAll('.ui-repeater__body')
const shown = (wrapper: VueWrapper) =>
  bodies(wrapper).map((body) => body.element instanceof HTMLElement && body.element.style.display !== 'none')
const titles = (wrapper: VueWrapper) => wrapper.findAll('.ui-repeater__title').map((title) => title.text())
const rowLabel = (key: 'move_down' | 'duplicate_label' | 'remove_label', n: number, title: string) =>
  label(`field.repeater.${key}`, { row: label('field.repeater.row_name', { n, title }) })
const button = (wrapper: VueWrapper, name: string) => wrapper.get(`button[aria-label="${name}"]`)
const byText = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

describe('Repeater rows that collapse', () => {
  it('opens a list of three rows and collapses a longer one', async () => {
    const three = await mount(rowsOf('One', 'Two', 'Three'))
    expect(shown(three)).toEqual([true, true, true])
    three.unmount()

    const four = await mount(rowsOf(...FOUR))
    expect(shown(four)).toEqual([false, false, false, false])
    expect(toggles(four).map((toggle) => toggle.attributes('aria-expanded'))).toEqual([
      'false',
      'false',
      'false',
      'false',
    ])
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
    const wrapper = await mount([{ label: 'One', size: 1 }, { label: '' }])
    expect(titles(wrapper)).toEqual(['One', label('field.repeater.item_label', { n: 2 })])
    await bodies(wrapper)[1]!.get('input[type="text"]').setValue('Second')
    expect(titles(wrapper)).toEqual(['One', 'Second'])
  })

  it('titles a row without text by its date', async () => {
    const dated: FieldDef = {
      type: 'repeater',
      options: { fields: { day: { type: 'datetime', options: { precision: 'date' } } } },
    }
    const wrapper = await mount([{ day: Date.UTC(2026, 4, 3, 12) }], { field: dated })
    expect(titles(wrapper)[0]).toContain('2026')
  })

  it('shows the next filled field behind the title and numbers each row for a screen reader', async () => {
    const rule: FieldDef = {
      type: 'repeater',
      options: { fields: { from: { type: 'text' }, to: { type: 'text' }, link: { type: 'link' } } },
    }
    const wrapper = await mount(
      [
        { from: '/old', to: '/new' },
        { from: '/shop', to: '', link: { type: 'external', url: 'https://example.com' } },
        { from: '', to: '' },
      ],
      { field: rule },
    )
    expect(
      toggles(wrapper).map((toggle) =>
        toggle.find('.ui-repeater__summary').exists() ? toggle.get('.ui-repeater__summary').text() : null,
      ),
    ).toEqual(['/new', 'https://example.com', null])
    expect(toggles(wrapper)[0]!.text()).toContain(label('field.repeater.item_label', { n: 1 }))
    expect(titles(wrapper)).toEqual(['/old', '/shop', label('field.repeater.item_label', { n: 3 })])
    expect(toggles(wrapper)[2]!.text()).toBe(label('field.repeater.item_label', { n: 3 }))
  })

  it('breaks an address in the title and the summary only after a slash, and leaves other texts alone', async () => {
    const rule: FieldDef = { type: 'repeater', options: { fields: { from: { type: 'text' }, to: { type: 'text' } } } }
    const wrapper = await mount(
      [
        { from: '/old/page', to: 'https://example.com/new/page' },
        { from: 'and/or here', to: 'plain' },
      ],
      { field: rule },
    )
    const parts = (toggle: number) =>
      toggles(wrapper)
        [toggle]!.findAll('.path-text__part')
        .map((part) => part.text())
    expect(parts(0)).toEqual(['/old/', 'page', 'https://example.com/', 'new/', 'page'])
    expect(parts(1)).toEqual([])
    expect(titles(wrapper)).toEqual(['/old/page', 'and/or here'])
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
    [
      'added',
      async (wrapper: VueWrapper) => {
        await wrapper.get('.ui-repeater__add').trigger('click')
      },
      4,
    ],
    [
      'inserted',
      async (wrapper: VueWrapper) => {
        await button(wrapper, label('field.repeater.insert_label', { n: 2 })).trigger('click')
      },
      1,
    ],
    [
      'duplicated',
      async (wrapper: VueWrapper) => {
        await button(wrapper, rowLabel('duplicate_label', 1, 'One')).trigger('click')
      },
      1,
    ],
  ])('opens a row that was %s and puts the focus on it', async (how, act, at) => {
    const wrapper = await mount(rowsOf(...FOUR))
    await act(wrapper)
    await nextTick()
    await nextTick()
    expect(shown(wrapper)).toEqual([0, 1, 2, 3, 4].map((i) => i === at))
    expect(document.activeElement).toBe(
      how === 'duplicated' ? toggles(wrapper)[at]!.element : bodies(wrapper)[at]!.get('input[type="text"]').element,
    )
  })

  it('keeps the state with the row when rows move or one is removed', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    await toggles(wrapper)[0]!.trigger('click')
    await button(wrapper, rowLabel('move_down', 1, 'One')).trigger('click')
    expect(titles(wrapper)).toEqual(['Two', 'One', 'Three', 'Four'])
    expect(shown(wrapper)).toEqual([false, true, false, false])
    await button(wrapper, rowLabel('remove_label', 1, 'Two')).trigger('click')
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
    const context = boundaryCast<EditorFormContext>(
      { markInvalid: vi.fn(), restores: computed(() => restores.value) },
      'host',
    )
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
    const wrapper = await mount([{ meta: 1 }, { meta: 2 }, { meta: 3 }, { meta: 4 }], {
      field: jsonField,
      provide: { [editorFormContextKey as symbol]: context },
    })
    await toggles(wrapper)[3]!.trigger('click')
    await bodies(wrapper)[3]!.get('textarea').setValue('{')
    await toggles(wrapper)[3]!.trigger('click')
    expect(toggles(wrapper)[3]!.text()).toContain(en['field.repeater.row_error'])

    revealInvalid(document.body)
    await nextTick()
    expect(shown(wrapper)).toEqual([false, false, false, true])
  })

  it('opens every row around an error in a nested list', async () => {
    const nested: FieldDef = {
      type: 'repeater',
      options: {
        fields: {
          name: { type: 'text' },
          links: { type: 'repeater', options: { fields: { title: { type: 'text' } } } },
        },
      },
    }
    const value = FOUR.map((name) => ({ name, links: FOUR.map((title) => ({ title })) }))
    const wrapper = await mount(value, { field: nested })
    await wrapper.setProps({
      rowErrors: { 1: { fields: { links: { rows: { 2: { fields: { title: 'Missing.' } } } } } } },
    })
    await nextTick()
    const open = wrapper
      .findAll('.ui-repeater__toggle[aria-expanded="true"]')
      .map((toggle) => toggle.get('.ui-repeater__title').text())
    expect(open).toEqual(['Two', 'Three'])
  })

  it('says under the header of a closed row what its note says, and leaves that to the field once open', async () => {
    const notes = ref({ items: { 1: [{ text: 'Matches a live page', field: 'label' }] } })
    const wrapper = await mount(rowsOf(...FOUR), { provide: { [rowNotesKey as symbol]: notes } })
    const rows = () => wrapper.findAll('.ui-repeater__row')
    const note = rows()[1]!.get('.ui-sort-row__note')
    expect(note.text()).toBe('Matches a live page')
    expect(toggles(wrapper)[1]!.find('.ui-sort-row__note').exists()).toBe(false)
    expect(toggles(wrapper)[1]!.attributes('aria-describedby')).toBe(note.element.parentElement!.id)
    expect(rows()[0]!.find('.ui-sort-row__note').exists()).toBe(false)
    await toggles(wrapper)[1]!.trigger('click')
    expect(rows()[1]!.find('.ui-sort-row__note').exists()).toBe(false)
    expect(toggles(wrapper)[1]!.attributes('aria-describedby')).toBeUndefined()
  })

  it('offers the whole of a cut title in a tooltip when its header takes the focus', async () => {
    const wrapper = await mount(rowsOf('A title far longer than its header', 'Short'))
    const cut = wrapper.findAll('.ui-repeater__title')[0]!.element
    Object.defineProperty(cut, 'clientWidth', { configurable: true, value: 40 })
    Object.defineProperty(cut, 'scrollWidth', { configurable: true, value: 400 })
    await keyboardFocus(toggles(wrapper)[1]!)
    await nextTick()
    expect(document.querySelector('.ui-tooltip')).toBeNull()
    await keyboardFocus(toggles(wrapper)[0]!)
    await nextTick()
    expect(document.querySelector('.ui-tooltip')?.textContent).toContain('A title far longer than its header')
  })

  it('collapses rows that can only be read', async () => {
    const wrapper = await mount(rowsOf(...FOUR), { provide: { [viewOnlyKey as symbol]: ref(true) } })
    expect(shown(wrapper)).toEqual([false, false, false, false])
    await toggles(wrapper)[0]!.trigger('click')
    expect(shown(wrapper)).toEqual([true, false, false, false])
    expect(byText(wrapper, en['field.repeater.expand_all'])).toBeDefined()
  })
})

describe('Repeater rows that are deleted', () => {
  const press = async () => {
    await nextTick()
    await nextTick()
  }
  const deleteRow = async (wrapper: VueWrapper, at: number) => {
    await wrapper.findAll('.ui-repeater__remove')[at]!.trigger('click')
    await press()
    return useToast().items.at(-1)!
  }

  it('names the row in a toast whose undo puts it back at its place, open', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    const toast = await deleteRow(wrapper, 1)
    expect(toast.message).toBe(label('field.repeater.removed_named', { n: 2, title: 'Two' }))
    expect(toast.action?.label).toBe(en['history.undo'])
    useToast().runAction(toast.id)
    await press()
    expect(titles(wrapper)).toEqual(FOUR)
    expect(shown(wrapper)).toEqual([false, true, false, false])
    expect(document.activeElement).toBe(toggles(wrapper)[1]!.element)
    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual(rowsOf(...FOUR))
  })

  it('does the same for a row of a nested list', async () => {
    const nested: FieldDef = {
      type: 'repeater',
      options: {
        fields: {
          name: { type: 'text' },
          links: { type: 'repeater', options: { fields: { title: { type: 'text' } } } },
        },
      },
    }
    const wrapper = await mount([{ name: 'Outer', links: [{ title: 'One' }, { title: 'Two' }] }], { field: nested })
    const inner = () => wrapper.findAll('.ui-repeater__body .ui-repeater__title').map((title) => title.text())
    await wrapper.findAll('.ui-repeater__body .ui-repeater__remove')[0]!.trigger('click')
    await press()
    expect(inner()).toEqual(['Two'])
    useToast().runAction(useToast().items.at(-1)!.id)
    await press()
    expect(inner()).toEqual(['One', 'Two'])
  })

  it('takes the offer back once the list shows another language, the form steps through its history or the list leaves', async () => {
    const restores = ref(0)
    const context = boundaryCast<EditorFormContext>(
      { markInvalid: vi.fn(), restores: computed(() => restores.value) },
      'host',
    )
    const wrapper = await mount(rowsOf(...FOUR), { provide: { [editorFormContextKey as symbol]: context } })
    await deleteRow(wrapper, 0)
    await wrapper.setProps({ locale: 'de' })
    expect(useToast().items).toHaveLength(0)
    await deleteRow(wrapper, 0)
    restores.value++
    await press()
    expect(useToast().items).toHaveLength(0)
    await deleteRow(wrapper, 0)
    wrapper.unmount()
    mounted = null
    expect(useToast().items).toHaveLength(0)
  })
})

describe('Repeater rows put back after a delete', () => {
  const press = async () => {
    await nextTick()
    await nextTick()
  }
  const remove = async (wrapper: VueWrapper, at: number) => {
    await wrapper.findAll('.ui-repeater__remove')[at]!.trigger('click')
    await press()
  }

  it('come back in their old order when the older delete is undone first', async () => {
    const wrapper = await mount(rowsOf('A', 'B', 'C'))
    await remove(wrapper, 0)
    await remove(wrapper, 0)
    const [older, newer] = useToast().items.map((toast) => toast.id)
    useToast().runAction(older!)
    await press()
    useToast().runAction(newer!)
    await press()
    expect(titles(wrapper)).toEqual(['A', 'B', 'C'])
  })

  it('never exceed the maximum: a list that filled up again offers no undo', async () => {
    const capped: FieldDef = { type: 'repeater', options: { fields: subFields, max: 2 } }
    const wrapper = await mount(rowsOf('A', 'B'), { field: capped })
    await remove(wrapper, 0)
    expect(useToast().items[0]?.action).toBeDefined()
    await wrapper.get('.ui-repeater__add').trigger('click')
    await press()
    expect(useToast().items.filter((toast) => toast.action)).toHaveLength(0)
  })

  it('offer no undo where the stored list is still full after the delete', async () => {
    const capped: FieldDef = { type: 'repeater', options: { fields: subFields, max: 2 } }
    const wrapper = await mount(rowsOf('A', 'B', 'C'), { field: capped })
    await remove(wrapper, 0)
    expect(useToast().items).toHaveLength(1)
    expect(useToast().items[0]!.action).toBeUndefined()
  })
})

describe('Repeater rows deleted before the value is replaced from outside', () => {
  const press = async () => {
    await nextTick()
    await nextTick()
  }

  it('takes the offer back, so that a row the new value holds is not doubled', async () => {
    const wrapper = await mount(rowsOf('A', 'B', 'C'))
    await wrapper.findAll('.ui-repeater__remove')[0]!.trigger('click')
    await press()
    expect(useToast().items).toHaveLength(1)
    await wrapper.setProps({ modelValue: rowsOf('A', 'B', 'C') })
    await press()
    expect(useToast().items).toHaveLength(0)
  })

  it('takes back the offer of a nested list whose entry is replaced by one with the same nested rows', async () => {
    const nested: FieldDef = {
      type: 'repeater',
      options: {
        fields: {
          name: { type: 'text' },
          links: { type: 'repeater', options: { fields: { title: { type: 'text' } } } },
        },
      },
    }
    const wrapper = await mount([{ name: 'Outer', links: [{ title: 'One' }, { title: 'Two' }] }], { field: nested })
    await wrapper.findAll('.ui-repeater__body .ui-repeater__remove')[0]!.trigger('click')
    await press()
    expect(useToast().items).toHaveLength(1)
    await wrapper.setProps({ modelValue: [{ name: 'Another', links: [{ title: 'Two' }] }] })
    await press()
    expect(useToast().items).toHaveLength(0)
  })
})

describe('Repeater rows that come back to the screen', () => {
  it('keeps the rows opened by hand for as long as the form remembers them', async () => {
    const provide = { [rowMemoryKey as symbol]: new Map() }
    const first = await mount(rowsOf(...FOUR), { provide })
    await toggles(first)[2]!.trigger('click')
    first.unmount()
    const second = await mount(rowsOf(...FOUR), { provide })
    expect(shown(second)).toEqual([false, false, true, false])
  })
})

describe('Repeater rows moved from the grip', () => {
  it('lifts with Space, moves with the arrows and drops with Space, naming the row', async () => {
    const wrapper = await mount(rowsOf(...FOUR))
    const grip = () => wrapper.findAll('[data-sort="grip"]')[0]!
    await grip().trigger('keydown', { key: ' ' })
    await grip().trigger('keydown', { key: 'ArrowDown' })
    expect(titles(wrapper)).toEqual(['Two', 'One', 'Three', 'Four'])
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.findAll('[data-sort="grip"]')[1]!.trigger('keydown', { key: ' ' })
    expect(titles(wrapper)).toEqual(['Two', 'One', 'Three', 'Four'])
    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual(rowsOf('Two', 'One', 'Three', 'Four'))
    expect(wrapper.get('.ui-repeater__live').text()).toBe(
      label('sortList.dropped', { label: label('field.repeater.row_name', { n: 1, title: 'One' }), pos: 2, total: 4 }),
    )
  })
})

describe('Repeater rows lifted while the value changes', () => {
  it('ends the lift, shows every row and moves none', async () => {
    const wrapper = await mount(rowsOf('A', 'B', 'D'))
    const grip = () => wrapper.findAll('[data-sort="grip"]')[1]!
    await grip().trigger('keydown', { key: ' ' })
    await grip().trigger('keydown', { key: 'ArrowDown' })
    await wrapper.setProps({ modelValue: rowsOf('A', 'B', 'C', 'D') })
    expect(titles(wrapper)).toEqual(['A', 'B', 'C', 'D'])
    expect(wrapper.findAll('[data-sort="grip"][aria-pressed="true"]')).toHaveLength(0)
    await grip().trigger('keydown', { key: ' ' })
    await grip().trigger('keydown', { key: ' ' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(titles(wrapper)).toEqual(['A', 'B', 'C', 'D'])
  })
})

describe('Repeater rows duplicated and then undone', () => {
  it('puts the focus of the vanishing copy on the row it was made from', async () => {
    const wrapper = await mount(rowsOf('One', 'Two'))
    await wrapper.findAll('.ui-repeater__duplicate')[1]!.trigger('click')
    await nextTick()
    const copy = toggles(wrapper)[2]!.element
    if (copy instanceof HTMLElement) copy.focus()
    expect(document.activeElement).toBe(copy)
    await wrapper.setProps({ modelValue: rowsOf('One', 'Two') })
    await nextTick()
    expect(document.activeElement).toBe(toggles(wrapper)[1]!.element)
  })
})

describe('Repeater rows in a narrow list', () => {
  it('has duplicate and delete as buttons and as one menu named after the row, the width of the list showing one', async () => {
    const wrapper = await mount(rowsOf('One', 'Two'))
    const row = label('field.repeater.row_name', { n: 1, title: 'One' })
    const first = wrapper.findAll('.ui-repeater__row')[0]!
    expect(first.find('.ui-sort-row__wide .ui-repeater__duplicate').exists()).toBe(true)
    expect(first.find('.ui-sort-row__wide .ui-repeater__remove').exists()).toBe(true)
    expect(
      button(wrapper, label('field.repeater.row_more', { row })).element.closest('.ui-sort-row__narrow'),
    ).not.toBeNull()
    expect(button(wrapper, label('field.repeater.move_down', { row })).attributes('aria-disabled')).toBeUndefined()
  })
})
