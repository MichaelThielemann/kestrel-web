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

interface Geometry { title: number, actions: (level: number) => number }

async function mountBar(geometry: Geometry) {
  const unsaved = ref(false)
  let level = ref(0)
  const Host = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null)
      level = useHeaderFold(root, ref(0), ref<FoldRoom>('beside'), undefined, unsaved).level
      const width = (name: string, value: () => number) => (el: unknown) => {
        if (el instanceof HTMLElement) Object.defineProperty(el, name, { configurable: true, get: value })
      }
      return () => h('div', { class: 'admin-bar', ref: width('clientWidth', () => 1000) }, [
        h('div', { class: 'record-title' }, [h('div', { class: 'record-title__text', style: 'min-width: 96px' }, [
          h('h1', { class: 'record-title__heading', ref: width('scrollWidth', () => geometry.title) }),
        ])]),
        h('div', { ref: (el: unknown) => {
          root.value = el instanceof HTMLElement ? el : null
          width('scrollWidth', () => geometry.actions(level.value))(el)
        } }),
      ])
    },
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await settle()
  return { unsaved, level: () => level.value, heading: () => wrapper.get('h1').element }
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
    ['folds until the title shows whole', 200, 3],
    ['reserves no more than 16rem for a long title', 400, 4],
    ['leaves a short title its minimum', 40, 0],
  ])('%s', async (_name, title, expected) => {
    const { level } = await mountBar({ title, actions: (step) => 900 - 40 * step })

    await vi.waitFor(() => expect(level()).toBe(expected))
  })

  it('takes no sixth step for the title: from there on its minimum is enough', async () => {
    const { level } = await mountBar({ title: 400, actions: (step) => 1000 - 20 * step })

    await vi.waitFor(() => expect(level()).toBe(5))
  })

  it('keeps what it reserved while the title is being typed, and measures again once it is saved', async () => {
    const geometry = { title: 200, actions: (step: number) => 900 - 40 * step }
    const { unsaved, level, heading } = await mountBar(geometry)
    await vi.waitFor(() => expect(level()).toBe(3))

    unsaved.value = true
    geometry.title = 250
    heading().textContent = 'A longer title'
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(level()).toBe(3)

    unsaved.value = false
    await vi.waitFor(() => expect(level()).toBe(4))
  })

  it('follows a title that arrives after the header, as long as nothing is unsaved', async () => {
    const geometry = { title: 40, actions: (step: number) => 900 - 40 * step }
    const { level, heading } = await mountBar(geometry)
    await vi.waitFor(() => expect(level()).toBe(0))

    geometry.title = 200
    heading().textContent = 'The title of the entry'

    await vi.waitFor(() => expect(level()).toBe(3))
  })
})
