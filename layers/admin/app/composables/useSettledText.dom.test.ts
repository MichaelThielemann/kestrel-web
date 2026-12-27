import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useSettledText } from './useSettledText'

describe('useSettledText', () => {
  it('takes a new text once it has stayed the same for 600 ms', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const source = ref('a')
    const scope = effectScope()
    onTestFinished(() => scope.stop())
    const settled = scope.run(() => useSettledText(() => source.value))
    source.value = 'b'
    await nextTick()
    await vi.advanceTimersByTimeAsync(599)
    expect(settled?.value).not.toBe('b')
    await vi.advanceTimersByTimeAsync(1)
    expect(settled?.value).toBe('b')
  })
})
