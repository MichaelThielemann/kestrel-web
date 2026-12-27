import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useNameTab } from './name-tab'

const observers: { callback: () => void; disconnect: ReturnType<typeof vi.fn> }[] = []

class FakeObserver {
  callback: () => void
  disconnect = vi.fn()
  observe = vi.fn()
  unobserve = vi.fn()
  constructor(callback: () => void) {
    this.callback = callback
    observers.push(this)
  }
}

describe('useNameTab', () => {
  afterEach(() => {
    observers.length = 0
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('places the tab again when the block changes its height, and stops watching the old block and on unmount', async () => {
    vi.stubGlobal('ResizeObserver', FakeObserver)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
    const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 60, 100, 40))
    const target = ref('a')
    const wrapper = await mountSuspended(
      defineComponent({
        setup() {
          const nameTab = useNameTab()
          return () =>
            h(
              'div',
              ['a', 'b'].map((id) => h('div', { key: id }, target.value === id ? [h('span', { ref: nameTab })] : [])),
            )
        },
      }),
    )
    const tab = () => wrapper.get('span').element
    expect(tab().dataset.side).toBe('above')

    box.mockReturnValue(new DOMRect(0, 60, 100, 100))
    observers.at(-1)?.callback()
    expect(tab().dataset.side).toBeUndefined()

    const first = observers.at(-1)
    target.value = 'b'
    await wrapper.vm.$nextTick()
    expect(first?.disconnect).toHaveBeenCalled()

    wrapper.unmount()
    expect(observers.every((observer) => observer.disconnect.mock.calls.length > 0)).toBe(true)
  })
})
