import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { en } from '#kestrel-admin/i18n/en'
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
    expect(wrapper.get('.ui-stat__value').text()).toBe('—no value')
  })

  it('is a link only when it has a target', async () => {
    const plain = await mountSuspended(Stat, { props: { label: 'Pages', value: 1 } })
    expect(plain.find('a').exists()).toBe(false)
    const linked = await mountSuspended(Stat, { props: { label: 'Pages', value: 1, to: '/admin/pages' } })
    expect(linked.get('a').attributes('href')).toBe('/admin/pages')
  })

  it('shows a short error beside the value without announcing it itself', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Pages', value: null, error: 'Count unavailable' } })
    expect(wrapper.get('.ui-stat__error').attributes('role')).toBeUndefined()
    expect(wrapper.get('.ui-stat__error').text()).toBe('Count unavailable')
  })

  it('shows a short warning with the icon of a warning, which is no error', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Pages', value: 3, warning: '2 stale' } })
    expect(wrapper.get('.ui-stat__warning').text()).toBe('2 stale')
    expect(wrapper.get('.ui-stat__warning .ui-icon').attributes('data-icon')).toBe('triangle-alert')
    expect(wrapper.find('.ui-stat__error').exists()).toBe(false)
  })

  it('tracks and aligns only numeric values', async () => {
    const number = await mountSuspended(Stat, { props: { label: 'Pages', value: 12 } })
    expect(number.get('.ui-stat__value').classes()).toContain('ui-stat__value--number')
    const text = await mountSuspended(Stat, { props: { label: 'Uptime', value: '0 min' } })
    expect(text.get('.ui-stat__value').classes()).not.toContain('ui-stat__value--number')
  })

  it('marks a linked cell with a chevron and an unlinked one without', async () => {
    const linked = await mountSuspended(Stat, { props: { label: 'Pages', value: 1, to: '/admin/pages' } })
    expect(linked.find('.ui-stat__go').exists()).toBe(true)
    const plain = await mountSuspended(Stat, { props: { label: 'Pages', value: 1 } })
    expect(plain.find('.ui-stat__go').exists()).toBe(false)
  })

  it('shows a skeleton instead of the dash while loading', async () => {
    const wrapper = await mountSuspended(Stat, { props: { label: 'Pages', value: null, loading: true } })
    expect(wrapper.find('.ui-stat__skeleton').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('—')
  })

  it('explains its value behind a button beside the label', async () => {
    const wrapper = await mountSuspended(Stat, {
      props: { label: 'Memory', value: '412 MB' },
      slots: { help: () => 'How much is in use.' },
    })
    expect(wrapper.get('.ui-heading-help .ui-stat__label').text()).toBe('Memory')
    expect(wrapper.get('.ui-heading-help button').attributes('aria-label')).toBe(
      en['field.helpFor'].replace('{name}', 'Memory'),
    )
    const plain = await mountSuspended(Stat, { props: { label: 'Memory', value: '412 MB' } })
    expect(plain.find('button').exists()).toBe(false)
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

  it('says it is busy once, as a status', async () => {
    const wrapper = await mountSuspended(StatStrip, {
      props: { label: 'Overview', busy: true, busyLabel: 'Loading' },
      slots: { default: () => [] },
    })
    expect(wrapper.get('[role="status"]').text()).toBe('Loading')
    expect(wrapper.get('ul').attributes('aria-busy')).toBe('true')
  })
})
