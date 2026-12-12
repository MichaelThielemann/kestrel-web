import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { PRESETS } from '../utils/preview-viewport'
import { usePreviewFrame } from './usePreviewFrame'

const pane = { width: 0, height: 0 }

class StubResizeObserver {
  observe() {}
  disconnect() {}
}

function clearViewportCookie(): void {
  document.cookie = 'kestrel-preview-viewport=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
}

async function mountFrame(width: number, height = 900) {
  pane.width = width
  pane.height = height
  let frame: ReturnType<typeof usePreviewFrame> | undefined
  const Probe = defineComponent({
    setup() {
      const stage = ref<HTMLElement | null>(null)
      frame = usePreviewFrame(stage, 1440)
      return () => h('div', { ref: stage })
    },
  })
  const wrapper = await mountSuspended(Probe, { attachTo: document.body })
  if (!frame) throw new Error('expected usePreviewFrame to run during setup')
  await nextTick()
  return { wrapper, frame }
}

describe('usePreviewFrame', () => {
  beforeEach(() => {
    clearViewportCookie()
    vi.stubGlobal('ResizeObserver', StubResizeObserver)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => pane.width)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => pane.height)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    clearViewportCookie()
  })

  it('fits by default and shows the page at the full pane width when the pane is wider than the desktop width', async () => {
    const { wrapper, frame } = await mountFrame(2000)
    expect(frame.fit.value).toBe(true)
    expect(frame.activePreset.value).toBeNull()
    expect(frame.shownWidth.value).toBe(2000)
    expect(frame.scalePct.value).toBe(100)
    expect(frame.viewportStyle.value.width).toBe('2000px')
    wrapper.unmount()
  })

  it('fills a narrower pane with the desktop width scaled down', async () => {
    const { wrapper, frame } = await mountFrame(720)
    expect(frame.shownWidth.value).toBe(1440)
    expect(frame.scalePct.value).toBe(50)
    expect(frame.viewportStyle.value.width).toBe('720px')
    wrapper.unmount()
  })

  it('leaves the fit when a size is picked, caps the desktop preset at its width, and fits again on request', async () => {
    const { wrapper, frame } = await mountFrame(2000)
    const desktop = PRESETS(1440)[0]!
    frame.selectPreset(desktop)
    expect(frame.fit.value).toBe(false)
    expect(frame.activePreset.value).toBe('desktop')
    expect(frame.viewportStyle.value.width).toBe('1440px')

    frame.fitToWidth()
    expect(frame.fit.value).toBe(true)
    expect(frame.activePreset.value).toBeNull()
    expect(frame.viewportStyle.value.width).toBe('2000px')
    wrapper.unmount()
  })

  it('leaves the fit when a height is typed, keeping the width the fit showed', async () => {
    const { wrapper, frame } = await mountFrame(2000)
    const input = document.createElement('input')
    input.value = '800'
    frame.commitDim('h', input)
    expect(frame.fit.value).toBe(false)
    expect(frame.width.value).toBe(2000)
    expect(frame.height.value).toBe(800)
    wrapper.unmount()
  })
})
