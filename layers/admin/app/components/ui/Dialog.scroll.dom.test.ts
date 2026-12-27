import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import Dialog from './Dialog.vue'

const observers: FakeResizeObserver[] = []

class FakeResizeObserver implements ResizeObserver {
  constructor(readonly callback: ResizeObserverCallback) {
    observers.push(this)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

function overflow(element: HTMLElement, scrollHeight: number, clientHeight: number) {
  Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight })
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight })
}

async function openWith(body: () => ReturnType<typeof h>) {
  const Host = defineComponent({
    setup() {
      return () => h(Dialog, { open: true, title: 'History' }, { default: body })
    },
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__body')).toBeTruthy())
  const element = document.body.querySelector<HTMLElement>('.ui-dialog__body')
  if (!element) throw new Error('dialog body missing')
  return element
}

async function measureAgain() {
  for (const observer of observers) observer.callback([], observer)
  await nextTick()
}

describe('Dialog scrolling body', () => {
  afterEach(() => {
    observers.length = 0
    vi.unstubAllGlobals()
  })

  it('takes a stop in the tab order, named after the dialog, when its text overflows and holds nothing focusable', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const body = await openWith(() => h('p', 'A long text'))
    overflow(body, 800, 300)
    await measureAgain()

    expect(body.getAttribute('tabindex')).toBe('0')
    expect(body.getAttribute('role')).toBe('region')
    expect(body.getAttribute('aria-label')).toBe('History')
  })

  it('stays out of the tab order when nothing overflows', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const body = await openWith(() => h('p', 'Short'))
    overflow(body, 200, 300)
    await measureAgain()

    expect(body.hasAttribute('tabindex')).toBe(false)
    expect(body.hasAttribute('role')).toBe(false)
  })

  it('leaves scrolling to the focusable content when the overflowing body holds some', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const body = await openWith(() => h('input', { type: 'text', 'aria-label': 'Name' }))
    overflow(body, 800, 300)
    await measureAgain()

    expect(body.hasAttribute('tabindex')).toBe(false)
  })

  it('measures again when its content changes without the box resizing', async () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    const body = await openWith(() => h('p', 'A long text'))
    overflow(body, 800, 300)
    await measureAgain()
    expect(body.getAttribute('tabindex')).toBe('0')

    const button = document.createElement('button')
    button.textContent = 'Reload'
    body.append(button)
    await vi.waitFor(() => expect(body.hasAttribute('tabindex')).toBe(false))

    button.disabled = true
    await vi.waitFor(() => expect(body.getAttribute('tabindex')).toBe('0'))
  })
})
