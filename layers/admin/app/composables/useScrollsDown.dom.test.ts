import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useScrollsDown } from './useScrollsDown'

const observed: Element[] = []
let resize: () => void = () => {}
let disconnected = 0

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe(element: Element) {
        observed.push(element)
      }
      disconnect() {
        disconnected += 1
      }
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  observed.splice(0)
  disconnected = 0
})

async function mountBox() {
  const shown = ref(false)
  let scrolls = ref(false)
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const box = ref<HTMLElement | null>(null)
        scrolls = useScrollsDown(box)
        return () => (shown.value ? h('div', { ref: box }, [h('span')]) : h('p'))
      },
    }),
  )
  return { wrapper, shown, scrolls: () => scrolls.value }
}

function size(element: Element, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(element, 'scrollHeight', { configurable: true, get: () => scrollHeight })
  Object.defineProperty(element, 'clientHeight', { configurable: true, get: () => clientHeight })
}

describe('useScrollsDown', () => {
  it('follows an element that appears later, watching it and its children, and lets go of it on unmount', async () => {
    const { wrapper, shown, scrolls } = await mountBox()
    expect(observed).toEqual([])

    shown.value = true
    await nextTick()
    const box = observed[0]!
    expect(observed.map((element) => element.tagName)).toEqual(['DIV', 'SPAN'])

    size(box, 500, 300)
    resize()
    expect(scrolls()).toBe(true)
    size(box, 300, 300)
    resize()
    expect(scrolls()).toBe(false)

    wrapper.unmount()
    expect(disconnected).toBeGreaterThan(0)
  })
})
