import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useHeaderFold, type FoldRoom } from './useHeaderFold'

async function mount() {
  const floor = ref(0)
  const room = ref<FoldRoom>('beside')
  const held = ref(false)
  let level = ref(0)
  const Host = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null)
      level = useHeaderFold(root, floor, room, held).level
      return () => h('div', { ref: root })
    },
  })
  const wrapper = await mountSuspended(Host)
  onTestFinished(() => wrapper.unmount())
  return { floor, held, level: () => level.value }
}

async function settle(): Promise<void> {
  for (let tick = 0; tick < 4; tick += 1) await nextTick()
}

interface Geometry {
  bar: number
  title: number
  language?: number
  actions: (level: number) => number
}

async function mountBar(geometry: Geometry) {
  const resized: (() => void)[] = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(report: () => void) {
        resized.push(report)
      }
      observe() {}
      disconnect() {}
    },
  )
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  let level = ref(0)
  const borrowed = ref(geometry.language !== undefined)
  const Host = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null)
      level = useHeaderFold(root, ref(0), ref<FoldRoom>('beside')).level
      const width = (name: string, value: () => number) => (el: unknown) => {
        if (el instanceof HTMLElement) Object.defineProperty(el, name, { configurable: true, get: value })
      }
      return () =>
        h('div', { class: 'admin-bar', ref: width('clientWidth', () => geometry.bar) }, [
          h('div', { class: 'record-title' }, [
            h('div', { class: 'record-title__text', style: 'min-width: 96px' }, [
              h('h1', { class: 'record-title__heading', ref: width('scrollWidth', () => geometry.title) }),
            ]),
            borrowed.value
              ? h('span', { class: 'title-locale', ref: width('offsetWidth', () => geometry.language ?? 0) })
              : null,
          ]),
          h('div', {
            ref: (el: unknown) => {
              root.value = el instanceof HTMLElement ? el : null
              width('scrollWidth', () => geometry.actions(level.value))(el)
            },
          }),
        ])
    },
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await settle()
  const resize = async () => {
    for (const report of resized) report()
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return { level: () => level.value, heading: () => wrapper.get('h1').element, borrowed, resize }
}

describe('useHeaderFold', () => {
  it('folds no further while held, and catches up once released', async () => {
    const { floor, held, level } = await mount()
    held.value = true
    await nextTick()

    floor.value = 3
    await settle()
    expect(level()).toBe(0)

    held.value = false
    await settle()
    expect(level()).toBe(3)
  })

  it.each([
    ['folds until the title shows whole', 200, 1],
    ['reserves no more than 16rem for a long title', 400, 2],
    ['leaves a short title its minimum', 40, 0],
  ])('%s', async (_name, title, expected) => {
    const { level } = await mountBar({ bar: 1000, title, actions: (step) => 900 - 100 * step })

    await vi.waitFor(() => expect(level()).toBe(expected))
  })

  it('makes room for the language of a borrowed title beside the title', async () => {
    const { level } = await mountBar({ bar: 1000, title: 200, language: 45, actions: (step) => 900 - 100 * step })

    await vi.waitFor(() => expect(level()).toBe(2))
  })

  it('keeps the room of that language when it goes, as it does once a title is typed', async () => {
    const geometry = { bar: 1000, title: 200, language: 45, actions: (step: number) => 900 - 100 * step }
    const { level, resize, borrowed } = await mountBar(geometry)
    await vi.waitFor(() => expect(level()).toBe(2))

    borrowed.value = false
    await nextTick()
    await resize()

    expect(level()).toBe(2)
  })

  it('takes no fourth step for the title: from there on its minimum is enough', async () => {
    const { level } = await mountBar({ bar: 1000, title: 400, actions: (step) => 1000 - 20 * step })

    await vi.waitFor(() => expect(level()).toBe(5))
  })

  it('leaves the title its minimum beside that language where it cannot show whole', async () => {
    const { level } = await mountBar({ bar: 1000, title: 400, language: 45, actions: (step) => 1000 - 21 * step })

    await vi.waitFor(() => expect(level()).toBe(7))
  })

  it('keeps what it reserved when the title changes, as it does at a save, while the bar keeps its width', async () => {
    const geometry = { bar: 1000, title: 200, actions: (step: number) => 900 - 100 * step }
    const { level, heading, resize } = await mountBar(geometry)
    await vi.waitFor(() => expect(level()).toBe(1))

    geometry.title = 250
    heading().textContent = 'A longer title'
    await resize()

    expect(level()).toBe(1)
  })

  it('measures the title again once the bar changes its width', async () => {
    const geometry = { bar: 1000, title: 200, actions: (step: number) => 900 - 100 * step }
    const { level, resize } = await mountBar(geometry)
    await vi.waitFor(() => expect(level()).toBe(1))

    geometry.title = 250
    geometry.bar = 1001
    await resize()

    await vi.waitFor(() => expect(level()).toBe(2))
  })
})
