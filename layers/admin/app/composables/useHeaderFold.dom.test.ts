import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished } from 'vitest'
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
})
