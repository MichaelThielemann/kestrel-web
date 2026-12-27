import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useHiddenBelow } from './useHiddenBelow'

class FakeResizeObserver {
  static all: FakeResizeObserver[] = []
  targets = new Set<Element>()
  constructor(private readonly callback: () => void) {
    FakeResizeObserver.all.push(this)
  }

  observe(target: Element) {
    this.targets.add(target)
  }
  unobserve(target: Element) {
    this.targets.delete(target)
  }
  disconnect() {
    this.targets.clear()
  }

  static resized(target: Element) {
    for (const observer of FakeResizeObserver.all) if (observer.targets.has(target)) observer.callback()
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  FakeResizeObserver.all = []
})

const ROW = 40
const sized = (element: Element, sizes: Record<string, () => number>) => {
  for (const [name, get] of Object.entries(sizes)) Object.defineProperty(element, name, { get, configurable: true })
}

describe('useHiddenBelow', () => {
  it('counts again when what the box holds grows while the box keeps its size, also in a part added later', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const parts = ref([1])
    let grown = 0
    const Box = defineComponent(() => {
      const box = ref<HTMLElement | null>(null)
      const below = useHiddenBelow(box, 'li', () => parts.value)
      return () =>
        h('div', [
          h(
            'div',
            { ref: box, class: 'box' },
            parts.value.map((part) => h('ul', { key: part }, [h('li'), h('li')])),
          ),
          h('p', below.value),
        ])
    })
    const wrapper = await mountSuspended(Box)
    onTestFinished(() => wrapper.unmount())
    const measured = () => {
      sized(wrapper.get('.box').element, { clientHeight: () => 2 * ROW, scrollTop: () => 0 })
      wrapper
        .findAll('li')
        .forEach((item, i) => sized(item.element, { offsetTop: () => i * ROW + grown, offsetHeight: () => ROW }))
    }
    const last = () => wrapper.findAll('ul').at(-1)!.element
    measured()

    grown = 10
    FakeResizeObserver.resized(last())
    await nextTick()
    expect(wrapper.get('p').text()).toBe('1')

    parts.value = [1, 2]
    await nextTick()
    measured()
    FakeResizeObserver.resized(last())
    await nextTick()
    expect(wrapper.get('p').text()).toBe('3')
  })
})
