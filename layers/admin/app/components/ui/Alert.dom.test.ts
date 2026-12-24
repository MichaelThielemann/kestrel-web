import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import Alert from './Alert.vue'

describe('KestrelUiAlert', () => {
  it.each([
    ['info', 'status'],
    ['success', 'status'],
    ['warning', 'alert'],
    ['error', 'alert'],
  ] as const)('announces a %s alert as %s', async (variant, role) => {
    const wrapper = await mountSuspended(Alert, { props: { variant }, slots: { default: 'Text' } })
    expect(wrapper.attributes('role')).toBe(role)
  })

  it('is a plain note without announcement when live is off', async () => {
    const wrapper = await mountSuspended(Alert, { props: { variant: 'warning', live: 'off' }, slots: { default: 'Text' } })
    expect(wrapper.attributes('role')).toBe('note')
  })

  it.each([
    ['info', 'info'],
    ['success', 'circle-check'],
    ['warning', 'triangle-alert'],
    ['error', 'circle-x'],
  ] as const)('shows a %s alert with its own icon, hidden from assistive technology', async (variant, icon) => {
    const wrapper = await mountSuspended(Alert, { props: { variant }, slots: { default: 'Text' } })
    const glyph = wrapper.get('.ui-alert__icon')
    expect(glyph.attributes('data-icon')).toBe(icon)
    expect(glyph.attributes('aria-hidden')).toBe('true')
  })

  it('renders the title above the body when one is given', async () => {
    const wrapper = await mountSuspended(Alert, { slots: { title: 'Heads up', default: 'Body text' } })
    expect(wrapper.get('.ui-alert__title').text()).toBe('Heads up')
    expect(wrapper.get('.ui-alert__body').text()).toBe('Body text')
  })

  it('sets what can be done about it below the text, in one place for every box', async () => {
    const wrapper = await mountSuspended(Alert, { props: { variant: 'error' }, slots: { default: 'It failed', actions: '<button>Retry</button>' } })

    expect(wrapper.get('.ui-alert__actions button').text()).toBe('Retry')
    expect(wrapper.get('.ui-alert__body').text()).toBe('It failed')
  })

  it('has no row of actions without any', async () => {
    const wrapper = await mountSuspended(Alert, { slots: { default: 'Text' } })

    expect(wrapper.find('.ui-alert__actions').exists()).toBe(false)
  })
})
