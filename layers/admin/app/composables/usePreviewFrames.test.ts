import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { usePreviewFrames } from './usePreviewFrames'

function start(src = ref('/_preview/a')) {
  vi.useFakeTimers()
  const scope = effectScope()
  return scope.run(() => usePreviewFrames(src))!
}

describe('usePreviewFrames', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps the shown frame until the new one is ready', () => {
    const { frames, shownId, busy, reload, reveal } = start()
    const first = frames.value[0]!.id
    reveal(first)
    reload()
    expect(frames.value).toHaveLength(2)
    expect(shownId.value).toBe(first)
    expect(busy.value).toBe(true)

    reload()
    expect(frames.value).toHaveLength(2)
    const next = frames.value[1]!.id
    reveal(next)
    expect(frames.value.map((frame) => frame.id)).toEqual([next])
    expect(busy.value).toBe(false)
  })

  it('reveals a loaded frame that never reports ready after a moment, whatever the frame before it does', () => {
    const { frames, shownId, reload, reveal, loaded } = start()
    const first = frames.value[0]!.id
    reveal(first)
    reload()
    const next = frames.value[1]!.id
    loaded(next)
    loaded(first)
    vi.advanceTimersByTime(999)
    expect(shownId.value).toBe(first)
    vi.advanceTimersByTime(1)
    expect(shownId.value).toBe(next)
  })

  it('shows nothing until the first frame of a source that was gone is ready', async () => {
    const src = ref('/_preview/a')
    const { frames, shownId, reveal } = start(src)
    reveal(frames.value[0]!.id)
    src.value = ''
    await nextTick()
    src.value = '/_preview/b'
    await nextTick()
    expect(frames.value.map((frame) => frame.src)).toEqual(['/_preview/b'])
    expect(shownId.value).toBe(0)
  })
})
