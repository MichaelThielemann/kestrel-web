import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { h } from 'vue'
import Menu, { type MenuItem } from './Menu.vue'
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
      props: {
        items: [
          { label: 'Edit', value: 'edit' },
          { label: 'Copy', value: 'copy' },
        ],
      },
      slots: { default: () => h('button', { id: 'outside', type: 'button' }, 'Target') },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())

    document
      .getElementById('outside')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 10 }),
      )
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

describe('Menu with a selection', () => {
  async function openMenu(props: { items: MenuItem[]; selection?: 'single' | 'multiple' }) {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(Menu, {
      props,
      slots: { default: () => h('button', { id: 'target', type: 'button' }, 'Target') },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())
    document
      .getElementById('target')
      ?.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 10 }),
      )
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    return menu
  }

  it('marks the chosen entry of a single selection with a check on the right', async () => {
    await openMenu({
      selection: 'single',
      items: [
        { label: 'List', value: 'list' },
        { label: 'Grid', value: 'grid', checked: true },
      ],
    })
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-menu [role="menuitemradio"]')).toHaveLength(2))
    const items = [...document.querySelectorAll('.ui-menu [role="menuitemradio"]')]
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    expect(items[1]?.querySelector('.ui-menu__tick svg')).not.toBeNull()
    expect(items[0]?.querySelector('.ui-menu__tick svg')).toBeNull()
  })

  it('shows a checkbox per entry of a multiple selection and keeps the menu open on a choice', async () => {
    const menu = await openMenu({
      selection: 'multiple',
      items: [
        { label: 'Advice', value: 'advice', checked: true },
        { label: 'Press', value: 'press' },
      ],
    })
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-menu [role="menuitemcheckbox"]')).toHaveLength(2))
    const items = [...document.querySelectorAll<HTMLElement>('.ui-menu [role="menuitemcheckbox"]')]
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    expect(items[0]?.querySelector('.ui-menu__box svg')).not.toBeNull()
    expect(items[1]?.querySelector('.ui-menu__box svg')).toBeNull()
    items[1]?.click()
    await vi.waitFor(() => expect(menu.emitted('select')?.at(-1)).toEqual(['press']))
    expect(document.querySelector('.ui-menu')).not.toBeNull()
  })

  it('stays a plain menu without a selection', async () => {
    await openMenu({ items: [{ label: 'Edit', value: 'edit', checked: true }] })
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-menu [role="menuitem"]')).toHaveLength(1))
    expect(document.querySelectorAll('.ui-menu [role="menuitem"]')).toHaveLength(1)
    expect(document.querySelector('.ui-menu__tick, .ui-menu__box')).toBeNull()
  })
})
