import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Clipped from './Clipped.vue'
import { keyboardFocus } from '../../utils/__fixtures__/keyboard-focus'

class ResizeObserverStub implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(): void {
    this.callback([], this)
  }
  unobserve(): void {}
  disconnect(): void {}
}

describe('KestrelUiClipped', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('has no tab stop and no tooltip while its text fits', async () => {
    const wrapper = await mountSuspended(Clipped, { props: { text: 'Short' }, attachTo: document.body })
    await wrapper.get('.ui-clipped').trigger('focus')

    expect(wrapper.get('.ui-clipped').attributes('tabindex')).toBeUndefined()
    expect(wrapper.get('.ui-clipped').attributes('title')).toBeUndefined()
    expect(document.body.querySelector('.ui-tooltip')).toBeNull()
    wrapper.unmount()
  })

  it("becomes a tab stop that opens the full text once it is clipped, and keeps the caller's class", async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
    const wrapper = await mountSuspended(Clipped, {
      props: { text: 'A rather long label' },
      attrs: { class: 'row-label' },
      attachTo: document.body,
    })
    const label = wrapper.get('.ui-clipped')

    expect(label.classes()).toContain('row-label')
    expect(label.attributes('tabindex')).toBe('0')
    await keyboardFocus(label)
    await vi.waitFor(() =>
      expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain('A rather long label'),
    )
    wrapper.unmount()
  })

  it('wraps between words when asked, and takes no tab stop inside another control', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
    const wrapper = await mountSuspended(Clipped, {
      props: { text: 'A rather long label', wrap: true, focusable: false },
      attachTo: document.body,
    })
    const label = wrapper.get('.ui-clipped')

    expect(label.classes()).toContain('ui-clipped--wrap')
    expect(label.attributes('tabindex')).toBeUndefined()
    wrapper.unmount()
  })
})
