import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { spyOnTimer } from '../../utils/__fixtures__/timers'
import RelativeTime from './RelativeTime.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

const FIVE_MINUTES_AGO = Date.now() - 5 * 60_000

describe('KestrelUiRelativeTime', () => {
  it('shows a dash for a missing time and no tab stop', async () => {
    const wrapper = await mountSuspended(RelativeTime, { props: { at: null } })

    expect(wrapper.text()).toBe('—no value')
    expect(wrapper.find('time').exists()).toBe(false)
  })

  it('writes the absolute time on its own line without a tab stop when stacked', async () => {
    const wrapper = await mountSuspended(RelativeTime, { props: { at: FIVE_MINUTES_AGO, stacked: true } })

    expect(wrapper.get('time').attributes('tabindex')).toBeUndefined()
    expect(wrapper.get('.ui-relative-time__absolute--stacked').text()).toContain(
      new Date(FIVE_MINUTES_AGO).getFullYear().toString(),
    )
    expect(wrapper.find('[tabindex]').exists()).toBe(false)
    expect(wrapper.find('[title]').exists()).toBe(false)
  })

  it('counts from the time given as now', async () => {
    const wrapper = await mountSuspended(RelativeTime, { props: { at: FIVE_MINUTES_AGO, now: FIVE_MINUTES_AGO } })
    expect(wrapper.get('time').text()).toBe('now')
    await wrapper.setProps({ now: FIVE_MINUTES_AGO + 2 * 60_000 })
    expect(wrapper.get('time').text()).toBe('2 minutes ago')
  })

  it('offers the absolute time in a tooltip that opens on focus and on a tap', async () => {
    const wrapper = await mountSuspended(RelativeTime, { props: { at: FIVE_MINUTES_AGO }, attachTo: document.body })
    const time = wrapper.get('time')
    expect(time.attributes('tabindex')).toBe('0')
    expect(time.attributes('title')).toBeUndefined()

    await keyboardFocus(time)
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(
        new Date(FIVE_MINUTES_AGO).getFullYear().toString(),
      ),
    )
    wrapper.unmount()
  })

  it('opens the tooltip on a tap and closes it on the next one', async () => {
    const wrapper = await mountSuspended(RelativeTime, { props: { at: FIVE_MINUTES_AGO }, attachTo: document.body })
    const time = wrapper.get('time')

    await time.trigger('pointerdown', { pointerType: 'touch' })
    const delays = spyOnTimer('setTimeout')
    await time.trigger('click')
    expect(delays()).toEqual([0])
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')).not.toBeNull())

    await time.trigger('pointerdown', { pointerType: 'touch' })
    await time.trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')).toBeNull())
    wrapper.unmount()
  })

  it('lets the caller word the relative part', async () => {
    const wrapper = await mountSuspended(RelativeTime, {
      props: { at: FIVE_MINUTES_AGO },
      slots: { default: '<template #default="{ relative }">Last tick {{ relative }}</template>' },
    })

    expect(wrapper.get('time').text()).toMatch(/^Last tick .+/)
  })
})
