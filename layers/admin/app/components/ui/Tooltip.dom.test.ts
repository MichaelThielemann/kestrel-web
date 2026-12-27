import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { TooltipProvider } from 'reka-ui'
import { h } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import Tooltip from './Tooltip.vue'

describe('KestrelUiTooltip', () => {
  it('opens 150 ms after the pointer rests unless a delay is given', async () => {
    const wrapper = await mountSuspended(Tooltip, { slots: { default: () => 'Trigger' } })
    expect(wrapper.findComponent(TooltipProvider).props('delayDuration')).toBe(150)
    wrapper.unmount()
  })

  it('opens on a tap on a trigger that is inactive and swallows its click', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const wrapper = await mountSuspended(Tooltip, {
      props: { touch: true },
      slots: {
        default: () => h('button', { 'aria-disabled': 'true' }, 'Trigger'),
        content: () => 'Saved a minute ago',
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const trigger = wrapper.get('button').element

    trigger.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }))
    trigger.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', bubbles: true }))
    await vi.runAllTimersAsync()

    expect(document.body.textContent).toContain('Saved a minute ago')
  })

  it('stays closed when a script focuses the trigger without a visible focus, and opens on the focus of the keyboard', async () => {
    const wrapper = await mountSuspended(Tooltip, {
      slots: { default: () => h('button', 'Trigger'), content: () => 'Replace' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const trigger = wrapper.get('button').element
    const visible = vi.spyOn(trigger, 'matches').mockReturnValue(false)
    trigger.focus()
    await flushPromises()
    expect(document.querySelector('.ui-tooltip')).toBeNull()

    trigger.blur()
    visible.mockReturnValue(true)
    trigger.focus()
    await vi.waitFor(() => expect(document.querySelector('.ui-tooltip')).not.toBeNull())
  })

  it('closes when it is switched off while it is open and stays closed when it is switched on again', async () => {
    const wrapper = await mountSuspended(Tooltip, {
      slots: { default: () => h('button', 'Trigger'), content: () => 'Nothing to save' },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    wrapper.get('button').element.focus()
    await vi.waitFor(() => expect(document.querySelector('.ui-tooltip')).not.toBeNull())

    await wrapper.setProps({ disabled: true })
    await vi.waitFor(() => expect(document.querySelector('.ui-tooltip')).toBeNull())
    await wrapper.setProps({ disabled: false })
    expect(document.querySelector('.ui-tooltip')).toBeNull()
  })
})
