import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import type { FieldOption } from '../../utils/field-component'
import ComboboxList from './ComboboxList.vue'

const options: FieldOption[] = [
  { value: 'a', label: 'Alpha', hint: 'Draft', detail: '/alpha' },
  { value: 'b', label: 'Beta' },
]

async function mountList(props: Record<string, unknown> = {}) {
  return mountSuspended(ComboboxList, {
    props: { options, chosen: [], multiple: false, loading: false, loadFailed: false, query: '', count: 0, ...props },
  })
}

describe('KestrelUiComboboxList', () => {
  it.each([
    ['loading', { options: [], loading: true }],
    ['empty', { options: [] }],
    ['failed', { options: [], loadFailed: true }],
    ['filled', {}],
  ])(
    'keeps a labelled listbox for the field to control when it is %s, with only options and groups inside',
    async (_state, props) => {
      const wrapper = await mountList(props)
      const list = wrapper.get('[role="listbox"]')
      const input = wrapper.get('[role="combobox"]')
      expect(input.attributes('aria-controls')).toBe(list.attributes('id'))
      expect(list.attributes('aria-label')).toBeTruthy()
      for (const child of list.element.children) expect(child.getAttribute('role')).toBe('group')
      expect(list.find('.ui-combobox__note').exists()).toBe(false)
      wrapper.unmount()
    },
  )

  it('neither points at an option nor picks one on Enter while the options are hidden behind the loading note', async () => {
    const wrapper = await mountList({ loading: true })
    const input = wrapper.get('input')
    expect(wrapper.findAll('[role="option"]')).toHaveLength(0)
    expect(input.attributes('aria-activedescendant')).toBeUndefined()
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('pick')).toBeUndefined()
    await input.trigger('keydown', { key: 'ArrowDown' })

    await wrapper.setProps({ loading: false })
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[0]?.attributes('id'))
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('pick')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows the loading and the empty note beside the listbox and marks the listbox busy while loading', async () => {
    const loading = await mountList({ options: [], loading: true })
    expect(loading.get('[role="listbox"]').attributes('aria-busy')).toBe('true')
    expect(loading.get('.ui-combobox__note').text()).not.toBe('')
    expect(loading.find('.ui-combobox__note .ui-spinner').exists()).toBe(true)
    loading.unmount()
    const empty = await mountList({ options: [] })
    expect(empty.get('[role="listbox"]').attributes('aria-busy')).toBeUndefined()
    expect(empty.find('.ui-combobox__note').exists()).toBe(true)
    empty.unmount()
  })

  it('puts the badge and the detail on a line of their own below the label when stacked', async () => {
    const wrapper = await mountList({ stacked: true })
    const item = wrapper.get('[role="option"]')
    expect(item.classes()).toContain('is-stacked')
    expect(item.get('.ui-combobox__title').text()).toBe('Alpha')
    const meta = item.get('.ui-combobox__meta')
    expect(meta.get('.ui-badge').text()).toBe('Draft')
    expect(meta.get('.ui-combobox__detail').text()).toBe('/alpha')
    expect(wrapper.findAll('[role="option"]')[1]?.find('.ui-combobox__meta').exists()).toBe(false)
    wrapper.unmount()
  })

  it('moves the active option back to the first one when the options change and activeFirst is set', async () => {
    const wrapper = await mountList({ activeFirst: true })
    const input = wrapper.get('[role="combobox"]')
    await input.trigger('keydown', { key: 'ArrowDown' })
    const second = wrapper.findAll('[role="option"]')[1]?.attributes('id')
    expect(input.attributes('aria-activedescendant')).toBe(second)
    await wrapper.setProps({ options: [...options, { value: 'c', label: 'Gamma' }] })
    expect(input.attributes('aria-activedescendant')).toBe(wrapper.findAll('[role="option"]')[0]?.attributes('id'))
    wrapper.unmount()
  })

  it('keeps the active option across a change of options without activeFirst', async () => {
    const wrapper = await mountList()
    const input = wrapper.get('[role="combobox"]')
    await input.trigger('keydown', { key: 'ArrowDown' })
    const second = wrapper.findAll('[role="option"]')[1]?.attributes('id')
    await wrapper.setProps({ options: [...options, { value: 'c', label: 'Gamma' }] })
    expect(input.attributes('aria-activedescendant')).toBe(second)
    wrapper.unmount()
  })
})

describe('KestrelUiComboboxList with entries that cannot be chosen now', () => {
  it('marks them, picks none of them by click or key, and says why below the list', async () => {
    const wrapper = await mountList({
      multiple: true,
      chosen: ['b'],
      count: 1,
      limit: 'Limit reached.',
      options: [
        { value: 'a', label: 'Alpha', disabled: true },
        { value: 'b', label: 'Beta' },
      ],
    })
    const [alpha, beta] = wrapper.findAll('[role="option"]')
    expect([alpha?.attributes('aria-disabled'), beta?.attributes('aria-disabled')]).toEqual(['true', undefined])
    await alpha?.trigger('click')
    await alpha?.trigger('pointermove')
    await wrapper.get('[role="combobox"]').trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('pick')).toBeUndefined()
    await beta?.trigger('click')
    expect(wrapper.emitted('pick')).toEqual([['b']])
    expect(wrapper.get('.ui-combobox__limit').text()).toBe('Limit reached.')
    wrapper.unmount()
  })
})
