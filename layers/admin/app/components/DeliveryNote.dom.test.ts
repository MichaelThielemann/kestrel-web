import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import DeliveryNote from './DeliveryNote.vue'

describe('DeliveryNote', () => {
  it.each([['failed', 'circle-x'], ['info', 'info']] as const)('marks a %s note with its own icon', async (tone, icon) => {
    const wrapper = await mountSuspended(DeliveryNote, { props: { tone, text: 'Two pages', rows: [], more: 0 } })

    expect(wrapper.get('.delivery-note__head svg').attributes('data-icon')).toBe(icon)
  })
})
