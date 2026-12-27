import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { h } from 'vue'
import Dialog from './Dialog.vue'

class FakeResizeObserver {
  static all: FakeResizeObserver[] = []
  targets: Element[] = []
  disconnected = false
  constructor(private readonly callback: () => void) {
    FakeResizeObserver.all.push(this)
  }

  observe(target: Element) {
    this.targets.push(target)
  }

  unobserve() {}

  disconnect() {
    this.disconnected = true
  }

  fire() {
    this.callback()
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  FakeResizeObserver.all = []
})

async function open(props: { anchor?: 'top' } = {}) {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  const wrapper = await mountSuspended(Dialog, {
    props: { open: true, title: 'Remove', ...props },
    slots: { default: () => [h('p', 'body'), h('input')], footer: () => h('button', 'Confirm') },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
  const content = document.body.querySelector<HTMLElement>('.ui-dialog__content')
  if (!content) throw new Error('the dialog has no content')
  let height = 200
  content.getBoundingClientRect = () => new DOMRect(0, 300, 100, height)
  Object.defineProperty(content, 'offsetHeight', { get: () => height, configurable: true })
  const grow = (next: number) => {
    height = next
    for (const observer of FakeResizeObserver.all)
      if (observer.targets.includes(content) && !observer.disconnected) observer.fire()
  }
  return { wrapper, content, grow }
}

const pointer = (content: HTMLElement, selector: string) =>
  content.querySelector(selector)?.dispatchEvent(new Event('pointerdown', { bubbles: true }))
const press = (content: HTMLElement) => pointer(content, '.ui-dialog__footer button')
const release = () => window.dispatchEvent(new Event('pointerup'))

describe('a centred dialog whose content changes after the person confirmed something in it', () => {
  it('keeps its lower edge where it was, so the buttons stay under the pointer', async () => {
    const { content, grow } = await open()
    press(content)
    grow(260)
    expect(content.style.top).toBe('240px')
    expect(content.hasAttribute('data-pinned')).toBe(true)
    grow(180)
    expect(content.style.top).toBe('320px')
  })

  it('holds the edge on a whole pixel when the dialog ends between two', async () => {
    const { content, grow } = await open()
    content.getBoundingClientRect = () => new DOMRect(0, 300.5, 100, 200)
    press(content)
    grow(260)
    expect(content.style.top).toBe('241px')
  })

  it('stops at the upper margin when it grows past the room above', async () => {
    const { content, grow } = await open()
    press(content)
    grow(900)
    expect(content.style.top).toBe('16px')
  })

  it('holds the edge for a form sent with Enter', async () => {
    const { content, grow } = await open()
    content.querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    grow(260)
    expect(content.style.top).toBe('240px')
  })

  it('stays centred on a press or typing in the body, so a control there does not move away', async () => {
    const { content, grow } = await open()
    pointer(content, 'p')
    content.querySelector('input')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    grow(260)
    expect(content.style.top).toBe('')
  })

  it('stays centred while nobody has acted in it', async () => {
    const { content, grow } = await open()
    grow(260)
    expect(content.style.top).toBe('')
  })

  it('leaves a dialog anchored at the top alone', async () => {
    const { content, grow } = await open({ anchor: 'top' })
    press(content)
    grow(260)
    expect(content.style.top).toBe('')
  })

  it('centres again after the window changed size', async () => {
    const { content, grow } = await open()
    press(content)
    release()
    grow(260)
    window.dispatchEvent(new Event('resize'))
    expect(content.style.top).toBe('')
    expect(content.hasAttribute('data-pinned')).toBe(false)
    grow(300)
    expect(content.style.top).toBe('')
  })

  it('drops its observer with the dialog', async () => {
    const { wrapper, content } = await open()
    press(content)
    await wrapper.setProps({ open: false })
    expect(FakeResizeObserver.all.filter((o) => o.targets.includes(content)).every((o) => o.disconnected)).toBe(true)
  })

  it('centres again once a shrunk dialog is let go and has settled', async () => {
    const { content, grow } = await open()
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    press(content)
    grow(120)
    vi.advanceTimersByTime(1000)
    expect(content.style.top).toBe('380px')
    release()
    vi.advanceTimersByTime(1000)
    expect(content.style.top).toBe('')
  })

  it('centres a dialog that shrinks only after the release', async () => {
    const { content, grow } = await open()
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    press(content)
    release()
    grow(120)
    vi.advanceTimersByTime(1000)
    expect(content.style.top).toBe('')
  })

  it('keeps a grown dialog where it is after the release', async () => {
    const { content, grow } = await open()
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    press(content)
    grow(260)
    release()
    vi.advanceTimersByTime(1000)
    expect(content.style.top).toBe('240px')
  })

  it('does not move the button away when the window changes size during a press', async () => {
    const { content, grow } = await open()
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
    press(content)
    grow(260)
    window.dispatchEvent(new Event('resize'))
    expect(content.style.top).toBe('240px')
    release()
    vi.advanceTimersByTime(1000)
    expect(content.style.top).toBe('')
  })
})
