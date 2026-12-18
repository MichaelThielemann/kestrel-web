import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Badge from './Badge.vue'

describe('KestrelUiBadge', () => {
  it('renders its slot text in a muted badge by default', async () => {
    const wrapper = await mountSuspended(Badge, { slots: { default: 'Draft' } })

    expect(wrapper.html()).toMatch(/^<span /)
    expect(wrapper.text()).toBe('Draft')
    expect(wrapper.classes()).toContain('ui-badge')
    expect(wrapper.attributes('data-variant')).toBe('muted')
  })

  it('renders the counter variant with its number as text', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'counter' }, slots: { default: '12' } })

    expect(wrapper.text()).toBe('12')
    expect(wrapper.attributes('data-variant')).toBe('counter')
  })

  it('renders the warning variant with its text', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'warning' }, slots: { default: 'No longer configured' } })

    expect(wrapper.text()).toBe('No longer configured')
    expect(wrapper.attributes('data-variant')).toBe('warning')
  })

  it('conveys its meaning through text, not through colour or an announcement role', async () => {
    const wrapper = await mountSuspended(Badge, { slots: { default: 'Finished' } })

    expect(wrapper.text()).not.toBe('')
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('aria-live')).toBeUndefined()
    expect(wrapper.attributes('aria-hidden')).toBeUndefined()
  })

  it('passes attributes such as an id to the root element', async () => {
    const wrapper = await mountSuspended(Badge, { attrs: { id: 'hint-1' }, slots: { default: 'Draft' } })

    expect(wrapper.attributes('id')).toBe('hint-1')
  })

  it('marks a muted badge with a dot next to its text', async () => {
    const wrapper = await mountSuspended(Badge, { slots: { default: 'Label' } })

    expect(wrapper.find('.ui-badge__dot').exists()).toBe(true)
    expect(wrapper.find('.ui-badge__icon').exists()).toBe(false)
    expect(wrapper.text()).toBe('Label')
  })

  it.each([
    ['info', 'info'],
    ['success', 'circle-check'],
    ['warning', 'triangle-alert'],
    ['danger', 'circle-x'],
  ] as const)('marks a %s badge with the icon of its tone instead of a dot', async (variant, icon) => {
    const wrapper = await mountSuspended(Badge, { props: { variant }, slots: { default: 'Label' } })

    expect(wrapper.get('.ui-badge__icon').attributes('data-icon')).toBe(icon)
    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
  })

  it('takes the icon the caller names in place of the dot', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'info', icon: 'clock' }, slots: { default: 'Scheduled' } })

    expect(wrapper.get('.ui-badge__icon').attributes('data-icon')).toBe('clock')
    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
  })

  it('shows a counter as its number alone', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'counter' }, slots: { default: '3' } })

    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
    expect(wrapper.find('.ui-badge__icon').exists()).toBe(false)
  })
})
