import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Badge from './Badge.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

describe('KestrelUiBadge', () => {
  it('renders its slot text in a muted badge by default', async () => {
    const wrapper = await mountSuspended(Badge, { slots: { default: 'Draft' } })

    expect(wrapper.html()).toMatch(/^<span /)
    expect(wrapper.text()).toBe('Draft')
    expect(wrapper.classes()).toContain('ui-badge')
    expect(wrapper.attributes('data-variant')).toBe('muted')
  })

  it('renders the counter variant with its number as text', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'counter' }, slots: { default: '12' } })

    expect(wrapper.text()).toBe('12')
    expect(wrapper.attributes('data-variant')).toBe('counter')
  })

  it('renders the warning variant with its text', async () => {
    const wrapper = await mountSuspended(Badge, {
      props: { variant: 'warning' },
      slots: { default: 'No longer configured' },
    })

    expect(wrapper.text()).toBe('No longer configured')
    expect(wrapper.attributes('data-variant')).toBe('warning')
  })

  it('draws a dot instead of the tone icon when asked, so a success pill reads as a plain state', async () => {
    const withIcon = await mountSuspended(Badge, { props: { variant: 'success' }, slots: { default: 'Active' } })
    const withDot = await mountSuspended(Badge, {
      props: { variant: 'success', dot: true },
      slots: { default: 'Active' },
    })

    expect(withIcon.find('.ui-badge__icon').exists()).toBe(true)
    expect(withIcon.find('.ui-badge__dot').exists()).toBe(false)
    expect(withDot.find('.ui-badge__icon').exists()).toBe(false)
    expect(withDot.find('.ui-badge__dot').exists()).toBe(true)
  })

  it('lets its text wrap and the badge shrink to its container when asked', async () => {
    const plain = await mountSuspended(Badge, { slots: { default: 'Draft' } })
    const wrapped = await mountSuspended(Badge, { props: { wrap: true }, slots: { default: 'Draft' } })

    expect(plain.classes()).not.toContain('ui-badge--wrap')
    expect(wrapped.classes()).toContain('ui-badge--wrap')
  })

  it('conveys its meaning through text, not through colour or an announcement role', async () => {
    const wrapper = await mountSuspended(Badge, { slots: { default: 'Finished' } })

    expect(wrapper.text()).not.toBe('')
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('aria-live')).toBeUndefined()
    expect(wrapper.attributes('aria-hidden')).toBeUndefined()
  })

  it('passes attributes such as an id to the root element', async () => {
    const wrapper = await mountSuspended(Badge, { attrs: { id: 'hint-1' }, slots: { default: 'Draft' } })

    expect(wrapper.attributes('id')).toBe('hint-1')
  })

  it('marks a muted badge with a dot next to its text', async () => {
    const wrapper = await mountSuspended(Badge, { slots: { default: 'Label' } })

    expect(wrapper.find('.ui-badge__dot').exists()).toBe(true)
    expect(wrapper.find('.ui-badge__icon').exists()).toBe(false)
    expect(wrapper.text()).toBe('Label')
  })

  it.each([
    ['info', 'info'],
    ['success', 'check'],
    ['warning', 'triangle-alert'],
    ['danger', 'circle-x'],
  ] as const)('marks a %s badge with the icon of its tone instead of a dot', async (variant, icon) => {
    const wrapper = await mountSuspended(Badge, { props: { variant }, slots: { default: 'Label' } })

    expect(wrapper.get('.ui-badge__icon').attributes('data-icon')).toBe(icon)
    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
  })

  it('takes the icon the caller names in place of the dot', async () => {
    const wrapper = await mountSuspended(Badge, {
      props: { variant: 'info', icon: 'clock' },
      slots: { default: 'Scheduled' },
    })

    expect(wrapper.get('.ui-badge__icon').attributes('data-icon')).toBe('clock')
    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
  })

  it('draws the counter in the danger tone by default and in the accent tone on request', async () => {
    const plain = await mountSuspended(Badge, { props: { variant: 'counter' }, slots: { default: '3' } })
    expect(plain.attributes('data-tone')).toBe('danger')
    const accent = await mountSuspended(Badge, {
      props: { variant: 'counter', tone: 'accent' },
      slots: { default: '3' },
    })
    expect(accent.attributes('data-tone')).toBe('accent')
    const chip = await mountSuspended(Badge, {
      props: { variant: 'info' },
      attrs: { tone: 'accent' },
      slots: { default: 'x' },
    })
    expect(chip.attributes('data-tone')).toBeUndefined()
  })

  it('shows a counter as its number alone', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'counter' }, slots: { default: '3' } })

    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
    expect(wrapper.find('.ui-badge__icon').exists()).toBe(false)
  })
  describe('clipped text', () => {
    class ResizeObserverStub implements ResizeObserver {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(): void {
        this.callback([], this)
      }
      unobserve(): void {}
      disconnect(): void {}
    }

    beforeEach(() => {
      vi.stubGlobal('ResizeObserver', ResizeObserverStub)
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('has no tooltip and no tab stop while its text fits', async () => {
      const wrapper = await mountSuspended(Badge, { slots: { default: 'Draft' }, attachTo: document.body })
      await wrapper.get('.ui-badge__label').trigger('focus')
      await wrapper.get('.ui-badge__label').trigger('pointermove')

      expect(wrapper.get('.ui-badge__label').attributes('tabindex')).toBeUndefined()
      expect(document.body.querySelector('.ui-tooltip')).toBeNull()
      wrapper.unmount()
    })

    it('becomes a tab stop that opens a tooltip with the full text once the text is clipped', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(200)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
      const wrapper = await mountSuspended(Badge, {
        slots: { default: 'Scheduled for publication' },
        attachTo: document.body,
      })
      const label = wrapper.get('.ui-badge__label')
      expect(label.attributes('tabindex')).toBe('0')

      await keyboardFocus(label)
      await vi.waitFor(() =>
        expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Scheduled for publication'),
      )
      wrapper.unmount()
    })

    it('keeps a text it leaves out for screen readers, without a tab stop on it', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(200)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1)
      const wrapper = await mountSuspended(Badge, {
        props: { variant: 'warning', wordless: true },
        slots: { default: 'Scheduled for publication' },
        attachTo: document.body,
      })

      expect(wrapper.classes()).toContain('ui-badge--wordless')
      expect(wrapper.text()).toBe('Scheduled for publication')
      expect(wrapper.get('.ui-badge__label').attributes('tabindex')).toBeUndefined()
      wrapper.unmount()
    })

    it('opens the tooltip with the full text on a tap and closes it on the next tap', async () => {
      vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(200)
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
      const wrapper = await mountSuspended(Badge, {
        slots: { default: 'Scheduled for publication' },
        attachTo: document.body,
      })
      const label = wrapper.get('.ui-badge__label')

      await label.trigger('pointerdown', { pointerType: 'touch' })
      await label.trigger('click')
      await vi.waitFor(() =>
        expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('Scheduled for publication'),
      )

      await label.trigger('pointerdown', { pointerType: 'touch' })
      await label.trigger('click')
      await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')).toBeNull())
      wrapper.unmount()
    })
  })
})

describe('KestrelUiBadge as an outline', () => {
  it('has neither dot nor icon and is neutral unless told otherwise', async () => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'outline' }, slots: { default: () => 'WAL' } })

    expect(wrapper.attributes('data-variant')).toBe('outline')
    expect(wrapper.attributes('data-tone')).toBe('neutral')
    expect(wrapper.find('.ui-badge__dot').exists()).toBe(false)
    expect(wrapper.find('.ui-badge__icon').exists()).toBe(false)
    expect(wrapper.text()).toBe('WAL')
  })

  it.each(['accent', 'success', 'warning', 'danger'] as const)('takes the %s tone', async (tone) => {
    const wrapper = await mountSuspended(Badge, { props: { variant: 'outline', tone }, slots: { default: () => 'x' } })

    expect(wrapper.attributes('data-tone')).toBe(tone)
  })
})
