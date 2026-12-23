import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import StatusDot from './StatusDot.vue'

describe('KestrelUiStatusDot', () => {
  it('is decoration only: the word next to it carries the state', async () => {
    const wrapper = await mountSuspended(StatusDot)

    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(wrapper.attributes('data-tone')).toBe('neutral')
    expect(wrapper.text()).toBe('')
  })

  it('says its tone to the stylesheet', async () => {
    const wrapper = await mountSuspended(StatusDot, { props: { tone: 'warning' } })

    expect(wrapper.attributes('data-tone')).toBe('warning')
  })
})
