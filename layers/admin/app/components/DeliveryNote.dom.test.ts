import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import DeliveryNote from './DeliveryNote.vue'

describe('DeliveryNote', () => {
  it.each([['failed', 'circle-x'], ['info', 'info']] as const)('marks a %s note with its own icon', async (tone, icon) => {
    const wrapper = await mountSuspended(DeliveryNote, { props: { tone, text: 'Two pages', rows: [], more: 0 } })

    expect(wrapper.get('.delivery-note__head svg').attributes('data-icon')).toBe(icon)
  })

  it('keeps the line of a cause that is not known', async () => {
    const wrapper = await mountSuspended(DeliveryNote, { props: { tone: 'failed', text: 'One page', cause: null, rows: [], more: 0 } })

    expect(wrapper.find('.ui-failure-lines__cause .ui-empty-text').exists()).toBe(true)
  })
})
