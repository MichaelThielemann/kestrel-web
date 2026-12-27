import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { rowNotesKey } from '../../utils/row-notes'
import { nextTick, ref } from 'vue'
import type { RowErrorMap } from '../../utils/row-errors'
import Repeater from './Repeater.vue'
import ActionMenu from '../ui/ActionMenu.vue'
import Tooltip from '../ui/Tooltip.vue'

const link: FieldDef = { type: 'text', label: 'Title', required: true }
const subFields: Record<string, FieldDef> = {
  from: { type: 'text', label: 'From', required: true },
  to: { type: 'text', label: 'To', required: true },
  links: { type: 'repeater', label: 'Links', options: { fields: { title: link } } },
}
const field: FieldDef = { type: 'repeater', options: { fields: subFields } }

const rows = [
  { from: '/a', to: '/b', links: [] },
  { from: '/c', to: '', links: [{ title: 'x' }, { title: '' }] },
]
const required = en['validation.required']
const empty = (places: string) => interpolate(en['gaps.empty'], { places })
const removeName = (title: string) =>
  interpolate(en['field.repeater.remove_label'], { row: interpolate(en['field.repeater.row_name'], { n: 2, title }) })

function mountRepeater(rowErrors: RowErrorMap, provide: Record<symbol, unknown> = {}) {
  return mountSuspended(Repeater, {
    props: {
      field,
      name: 'Rules',
      fieldKey: 'rules',
      locale: 'en',
      modelValue: rows,
      rowErrors: boundaryCast<never>(rowErrors, 'host'),
    },
    global: { provide },
  })
}

const row = (wrapper: Awaited<ReturnType<typeof mountRepeater>>, n: number) =>
  wrapper.findAll('.ui-repeater__rows > .ui-repeater__row-wrap')[n]!

describe('Repeater row marks', () => {
  it('names the empty places of a row at its mark', async () => {
    const wrapper = await mountRepeater({
      1: { fields: { to: required, links: { rows: { 1: { fields: { title: required } } } } } },
    })
    const head = row(wrapper, 1).get('.ui-repeater__toggle')

    expect(head.get('.ui-repeater__marker-text').text()).toBe(
      empty(`To, Links › ${interpolate(en['gaps.row'], { n: 2 })} › Title`),
    )
  })

  it('puts the tooltip of a marked row at its mark', async () => {
    const wrapper = await mountRepeater({ 1: { fields: { to: required } } })
    const toggleTips = wrapper
      .findAllComponents(Tooltip)
      .filter((tip) => /\/(a|c)\b/.test(tip.text()) && tip.find('.ui-repeater__toggle').exists())

    expect(toggleTips.map((tip) => boundaryCast<string>(tip.props('align'), 'host'))).toEqual(['center', 'end'])
  })

  it('keeps the plain mark for another problem of a row', async () => {
    const wrapper = await mountRepeater({ 1: { fields: { to: 'Not allowed here.' } } })

    expect(row(wrapper, 1).get('.ui-repeater__marker-text').text()).toBe(en['field.repeater.row_error'])
  })

  it('offers removal beside the mark where the other actions are in the menu', async () => {
    const wrapper = await mountRepeater({ 1: { fields: { to: required } } })
    const marked = row(wrapper, 1)
    const beside = marked.findAll(`.ui-sort-row__narrow button[aria-label="${removeName('/c')}"]`)

    expect(beside).toHaveLength(1)
    expect(row(wrapper, 0).find('.ui-sort-row__narrow .ui-repeater__remove').exists()).toBe(false)
    const menus = wrapper
      .findAllComponents(ActionMenu)
      .filter((menu) => /\/(a|c)\b/.test(String(menu.props('label'))))
      .map((menu) => boundaryCast<{ value: string }[]>(menu.props('items'), 'host').map((item) => item.value))
    expect(menus).toEqual([
      ['duplicate', 'remove'],
      ['up', 'down', 'duplicate'],
    ])

    await beside[0]!.trigger('click')
    expect(wrapper.findAll('.ui-repeater__rows > .ui-repeater__row-wrap')).toHaveLength(1)
  })

  it('moves a marked row from its menu', async () => {
    const wrapper = await mountRepeater({ 0: { fields: { to: required } } })
    const menu = wrapper.findAllComponents(ActionMenu).find((found) => /\/a\b/.test(String(found.props('label'))))!

    const events = boundaryCast<{ $emit: (name: string, value: unknown) => void }>(menu.vm, 'host')
    events.$emit('select', 'down')
    events.$emit('close-auto-focus', new Event('focus', { cancelable: true }))
    await nextTick()

    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual([rows[1], rows[0]])
  })

  it('leaves out the note of a field that carries its own error', async () => {
    const notes = ref({ rules: { 1: [{ text: 'Not applied', field: 'to' }] } })
    const wrapper = await mountRepeater({ 1: { fields: { to: required } } }, { [rowNotesKey as symbol]: notes })

    expect(wrapper.find('.redirect-note').exists()).toBe(false)

    await wrapper.setProps({ rowErrors: {} })
    expect(wrapper.get('.redirect-note').text()).toBe('Not applied')
  })
})
