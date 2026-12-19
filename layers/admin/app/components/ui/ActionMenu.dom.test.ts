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

  it('stays modal while open: the rest of the page is aria-hidden, outside pointer events are off and Tab is held', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const outside = document.createElement('button')
    outside.type = 'button'
    document.body.append(outside)
    onTestFinished(() => outside.remove())
    const menu = await mountSuspended(ActionMenu, {
      props: { items: [{ label: 'Edit', value: 'edit' }], label: 'Actions' },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())

    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())

    expect(outside.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(document.body.style.pointerEvents).toBe('none')
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.activeElement?.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(true)
  })
})

describe('ActionMenu separators', () => {
  it('draws a rule above an item that asks for one and above no other', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(ActionMenu, {
      props: { items: [{ label: 'Edit', value: 'edit' }, { label: 'Delete', value: 'delete', danger: true, separatorBefore: true }], label: 'Actions' },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())

    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const separators = document.querySelectorAll('.ui-menu__sep')
    expect(separators).toHaveLength(1)
    expect(separators[0]?.nextElementSibling?.textContent).toBe('Delete')
    expect(separators[0]?.previousElementSibling?.textContent).toBe('Edit')
  })
})
