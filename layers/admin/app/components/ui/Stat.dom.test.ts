import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Stat from './Stat.vue'
import StatStrip from './StatStrip.vue'

describe('Stat', () => {
  it('shows the label, the value and a hint', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Pages', value: 248, hint: '+6 this week' } })
    expect(wrapper.get('.ui-stat__label').text()).toBe('Pages')
    expect(wrapper.get('.ui-stat__value').text()).toBe('248')
    expect(wrapper.get('.ui-stat__hint').text()).toBe('+6 this week')
  })

  it('shows a dash for a value that is not known', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Pages', value: null } })
    expect(wrapper.get('.ui-stat__value').text()).toBe('—')
  })

  it('is a link only when it has a target', async () => {
    const plain = await mountSuspended(Stat, { props: { label: 'Pages', value: 1 } })
    expect(plain.find('a').exists()).toBe(false)
    const linked = await mountSuspended(Stat, { props: { label: 'Pages', value: 1, to: '/admin/pages' } })
    expect(linked.get('a').attributes('href')).toBe('/admin/pages')
  })

  it('announces an error beside the value', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Pages', value: null, error: 'Count unavailable' } })
    expect(wrapper.get('.ui-stat__error').attributes('role')).toBe('alert')
    expect(wrapper.get('.ui-stat__error').text()).toBe('Count unavailable')
  })

  it('sets a text value in the plain style', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Home', value: 'Single entry', plain: true } })
    expect(wrapper.get('.ui-stat__value').classes()).toContain('ui-stat__value--plain')
  })
})

describe('StatStrip', () => {
  it('lists its cells under the given name', async () => {
    const wrapper = await mountSuspended(StatStrip, { props: { label: 'Overview' }, slots: { default: () => [] } })
    expect(wrapper.get('ul').attributes('aria-label')).toBe('Overview')
  })
})
