import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import DisabledHint from './DisabledHint.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

const button = '<button type="button" disabled>Save</button>'

describe('KestrelUiDisabledHint', () => {
  it('wraps the control without a tab stop while there is no reason', async () => {
    const wrapper = await mountSuspended(DisabledHint, { slots: { default: button } })

    expect(wrapper.get('.ui-disabled-hint').attributes('tabindex')).toBeUndefined()
    expect(wrapper.get('button').text()).toBe('Save')
  })

  it('gives a disabled control a tab stop that names the reason in a tooltip', async () => {
    const wrapper = await mountSuspended(DisabledHint, {
      props: { reason: 'Nothing changed' },
      slots: { default: button },
      attachTo: document.body,
    })
    const hint = wrapper.get('.ui-disabled-hint')

    expect(hint.attributes('tabindex')).toBe('0')
    await keyboardFocus(hint)
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Nothing changed'))
    wrapper.unmount()
  })

  it('takes the tab stop its surroundings give it, for a list with one tab stop', async () => {
    const wrapper = await mountSuspended(DisabledHint, {
      props: { reason: 'Nothing changed', tabindex: -1 },
      slots: { default: button },
    })
    expect(wrapper.get('.ui-disabled-hint').attributes('tabindex')).toBe('-1')
    await wrapper.setProps({ reason: undefined })
    expect(wrapper.get('.ui-disabled-hint').attributes('tabindex')).toBeUndefined()
    wrapper.unmount()
  })
})
