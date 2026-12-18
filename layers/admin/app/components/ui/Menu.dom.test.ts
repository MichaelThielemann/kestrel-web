import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { h } from 'vue'
import Menu from './Menu.vue'
import PortalHost from './PortalHost.vue'

beforeAll(() => {
  const base: MediaQueryList = {
    matches: false,
    media: '',
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }
  window.matchMedia = (media: string) => ({ ...base, media })
})

describe('Menu', () => {
  it('keeps the focus inside an open context menu when Tab is pressed', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(Menu, {
      props: { items: [{ label: 'Edit', value: 'edit' }, { label: 'Copy', value: 'copy' }] },
      slots: { default: () => h('button', { id: 'outside', type: 'button' }, 'Target') },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())

    document.getElementById('outside')?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 10 }))
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const content = document.querySelector<HTMLElement>('.ui-menu')
    await vi.waitFor(() => expect(content?.contains(document.activeElement)).toBe(true))

    expect(document.getElementById('outside')?.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(document.body.style.pointerEvents).toBe('none')

    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.activeElement?.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(true)
    expect(content?.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.getElementById('outside'))
  })
})
