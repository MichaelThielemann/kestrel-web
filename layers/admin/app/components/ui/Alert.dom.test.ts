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
})
