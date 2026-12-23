import { mountSuspended } from '@nuxt/test-utils/runtime'
import { TooltipProvider } from 'reka-ui'
import { describe, expect, it } from 'vitest'
import Tooltip from './Tooltip.vue'

describe('KestrelUiTooltip', () => {
  it('opens 150 ms after the pointer rests unless a delay is given', async () => {
    const wrapper = await mountSuspended(Tooltip, { slots: { default: () => 'Trigger' } })
    expect(wrapper.findComponent(TooltipProvider).props('delayDuration')).toBe(150)
    wrapper.unmount()
  })
})
