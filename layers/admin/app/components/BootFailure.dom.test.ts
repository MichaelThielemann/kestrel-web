import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import BootFailure from './BootFailure.vue'

describe('BootFailure', () => {
  it('marks the failure with the crossed circle of an error', async () => {
    const wrapper = await mountSuspended(BootFailure, { props: { error: 'The server did not answer.' } })

    expect(wrapper.get('.boot-failure__icon').attributes('data-icon')).toBe('circle-x')
  })
})
