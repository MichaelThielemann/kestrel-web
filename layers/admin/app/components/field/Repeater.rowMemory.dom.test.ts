import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { rowMemoryKey, rowsAreStored, type RowMemory } from '../../utils/row-memory'
import { rowHeirs } from '../../utils/row-pairs'
import Repeater from './Repeater.vue'

const field: FieldDef = { type: 'repeater', options: { fields: { label: { type: 'text' } } } }
const rowsOf = (...labels: string[]) => labels.map((label) => ({ label }))
const STORED = rowsOf('The harbour opens at nine', 'Lockers at the gate')

let mounted: VueWrapper | null = null
afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.innerHTML = ''
})

async function mount(modelValue: Record<string, unknown>[], memory: Map<string, RowMemory>) {
  const wrapper = await mountSuspended(Repeater, {
    attachTo: document.body,
    props: { field, name: 'Items', fieldKey: 'items', locale: 'en', modelValue },
    global: { provide: { [rowMemoryKey]: memory } },
  })
  mounted = wrapper
  return wrapper
}

describe('the keys of the rows, compared with the stored rows', () => {
  const pairs = (memory: Map<string, RowMemory>, now: Record<string, unknown>[]) =>
    rowHeirs(STORED, now, memory.get('items/items')).flatMap(([first], from) =>
      first?.changed ? [[from, first.at]] : [],
    )

  it('does not go by the places of rows that a restored draft moved and changed', async () => {
    const memory = new Map<string, RowMemory>()
    const wrapper = await mount(STORED, memory)
    const draft = rowsOf('Lockers at the south gate', 'The harbour opens at ten')
    await wrapper.setProps({ modelValue: draft })
    expect(pairs(memory, draft)).toEqual([
      [0, 1],
      [1, 0],
    ])
  })

  it('does not go by them after such a change either that came while the list was not on screen', async () => {
    const memory = new Map<string, RowMemory>()
    ;(await mount(STORED, memory)).unmount()
    const draft = rowsOf('Lockers at the south gate')
    await mount(draft, memory)
    expect(pairs(memory, draft)).toEqual([[1, 0]])
  })

  it('knows a row the person added again when an undo takes back what was typed there', async () => {
    const memory = new Map<string, RowMemory>()
    const wrapper = await mount(STORED, memory)
    await wrapper.findAll('.ui-repeater__remove')[0]!.trigger('click')
    await wrapper.get('.ui-repeater__add').trigger('click')
    await wrapper.findAll('input')[1]!.setValue('Bicycles at the quay')
    const now = [STORED[1]!, { label: 'Bicycles' }]
    await wrapper.setProps({ modelValue: now })
    expect(pairs(memory, now)).toEqual([])
  })

  it('goes by the keys again once the rows are stored', async () => {
    const memory = new Map<string, RowMemory>()
    const wrapper = await mount(rowsOf('One'), memory)
    await wrapper.setProps({ modelValue: STORED })
    rowsAreStored(memory, () => ({ items: STORED }))
    await wrapper.findAll('.ui-repeater__remove')[1]!.trigger('click')
    await wrapper.get('input').setValue('Lockers')
    expect(pairs(memory, rowsOf('Lockers'))).toEqual([[0, 0]])
  })
})
