import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import EditorRefusal from './EditorRefusal.vue'

describe('EditorRefusal', () => {
  it('offers the jump to the first marked block where the notice names no place', async () => {
    const wrapper = await mountSuspended(EditorRefusal, { props: { places: [], blocked: false, error: 'A block was refused.', jumps: true } })

    await wrapper.get('.editor__error-action').trigger('click')

    expect(wrapper.emitted('reveal')).toHaveLength(1)
  })
})
