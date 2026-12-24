import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import EmptyText from './EmptyText.vue'

describe('KestrelUiEmptyText', () => {
  it('says a line in the muted colour', async () => {
    const wrapper = await mountSuspended(EmptyText, { slots: { default: () => 'No steps' } })
    expect(wrapper.get('p').classes()).toContain('ui-empty-text')
    expect(wrapper.text()).toBe('No steps')
  })

  it.each([undefined, null, '', '—'])('draws the muted dash for a missing value (%j)', async (value) => {
    const wrapper = await mountSuspended(EmptyText, { props: { as: 'span', value } })
    expect(wrapper.get('span').classes()).toContain('ui-empty-text')
    expect(wrapper.text()).toBe('—')
  })

  it.each([['1.2.0', '1.2.0'], [0, '0']])('shows a value that is there as it is (%j)', async (value, shown) => {
    const wrapper = await mountSuspended(EmptyText, { props: { as: 'span', value } })
    expect(wrapper.find('.ui-empty-text').exists()).toBe(false)
    expect(wrapper.text()).toBe(shown)
  })
})
