import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import ActionMenu from './ActionMenu.vue'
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

describe('ActionMenu trigger', () => {
  it('keeps its tab stop and gets the focus back once the menu closes', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(ActionMenu, {
      props: { items: [{ label: 'Edit', value: 'edit' }], label: 'Actions', triggerTabindex: 0 },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())
    const trigger = menu.get('button').element

    expect(trigger.getAttribute('tabindex')).toBe('0')
    trigger.focus()
    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())

    document.querySelector('.ui-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).toBeNull())
    expect(trigger.getAttribute('tabindex')).toBe('0')
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger))
  })
})
