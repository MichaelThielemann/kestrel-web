import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { h, nextTick } from 'vue'
import ActionMenu from './ActionMenu.vue'
import type { MenuItem } from './Menu.vue'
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
  it('draws its dots as the icon of its button, so they take the size of the button', async () => {
    const menu = await mountSuspended(ActionMenu, {
      props: { items: [{ label: 'Edit', value: 'edit' }], label: 'Actions', size: 'md' },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())
    expect(menu.find('.ui-button--icon-md .ui-button__icon').exists()).toBe(true)
  })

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

  it('leaves the focus where the chosen action put it while the menu closed', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const field = document.createElement('input')
    document.body.append(field)
    onTestFinished(() => field.remove())
    const menu = await mountSuspended(ActionMenu, {
      props: { items: [{ label: 'Publish', value: 'publish' }], label: 'Actions' },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())
    menu.get('button').element.focus()
    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())

    const focused = vi.spyOn(menu.get('button').element, 'focus')
    document.querySelector<HTMLElement>('.ui-menu__item')?.click()
    await nextTick()
    await nextTick()
    field.focus()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(document.querySelector('.ui-menu')).toBeNull()
    expect(focused).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field)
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
      props: {
        items: [
          { label: 'Edit', value: 'edit' },
          { label: 'Delete', value: 'delete', danger: true, separatorBefore: true },
        ],
        label: 'Actions',
      },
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

describe('ActionMenu entries in the danger colour', () => {
  it('stand together at the end behind one rule, in their own order', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(ActionMenu, {
      props: {
        items: [
          { label: 'Delete', value: 'delete', danger: true, separatorBefore: true },
          { label: 'Edit', value: 'edit' },
          { label: 'Discard', value: 'discard', danger: true },
          { label: 'Plan', value: 'plan' },
        ],
        label: 'Actions',
      },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())

    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const rows = Array.from(document.querySelectorAll('.ui-menu > *'), (row) =>
      row.matches('.ui-menu__sep') ? '-' : row.textContent,
    )
    expect(rows).toEqual(['Edit', 'Plan', '-', 'Delete', 'Discard'])
  })
})

describe('ActionMenu hints', () => {
  it('writes the hint of an entry under its label and leaves other entries without one', async () => {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(ActionMenu, {
      props: {
        items: [
          { label: 'Publish', value: 'publish', disabled: true, hint: 'Required fields are empty.' },
          { label: 'Edit', value: 'edit' },
        ],
        label: 'Actions',
      },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())

    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    const [publish, edit] = Array.from(document.querySelectorAll('.ui-menu [role="menuitem"]'))
    expect(publish?.querySelector('.ui-menu__hint')?.textContent).toBe('Required fields are empty.')
    expect(publish?.getAttribute('data-disabled')).not.toBeNull()
    expect(edit?.querySelector('.ui-menu__hint')).toBeNull()
  })
})

describe('ActionMenu with a selection', () => {
  async function openMenu(items: MenuItem[], selection: 'single' | 'multiple' | 'toggle') {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(ActionMenu, {
      props: { items, selection, label: 'View' },
      attachTo: document.body,
    })
    onTestFinished(() => menu.unmount())
    await menu.get('button').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    return menu
  }

  it('gives a single selection the radio role and a check on the chosen entry', async () => {
    await openMenu(
      [
        { label: 'List', value: 'list' },
        { label: 'Grid', value: 'grid', checked: true },
      ],
      'single',
    )
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-menu [role="menuitemradio"]')).toHaveLength(2))
    const items = [...document.querySelectorAll('.ui-menu [role="menuitemradio"]')]
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    expect(document.querySelector('.ui-menu [role="menuitemcheckbox"]')).toBeNull()
    expect(items[1]?.querySelector('.ui-menu__tick svg')).not.toBeNull()
  })

  it('shows checkboxes for a multiple selection and stays open after a choice', async () => {
    const menu = await openMenu(
      [
        { label: 'Advice', value: 'advice', checked: true },
        { label: 'Press', value: 'press' },
      ],
      'multiple',
    )
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-menu [role="menuitemcheckbox"]')).toHaveLength(2))
    document.querySelectorAll<HTMLElement>('.ui-menu [role="menuitemcheckbox"]')[1]?.click()
    await vi.waitFor(() => expect(menu.emitted('select')?.at(-1)).toEqual(['press']))
    expect(document.querySelector('.ui-menu')).not.toBeNull()
  })

  it('mixes switches and plain entries in a toggle selection, each behind its icon, and closes after a switch', async () => {
    const menu = await openMenu(
      [
        { label: 'Underline', value: 'underline', icon: 'link', checked: true },
        { label: 'Rule', value: 'rule', icon: 'link' },
      ],
      'toggle',
    )
    await vi.waitFor(() => expect(document.querySelector('.ui-menu [role="menuitemcheckbox"]')).not.toBeNull())
    const toggle = document.querySelector<HTMLElement>('.ui-menu [role="menuitemcheckbox"]')!
    const plain = document.querySelector<HTMLElement>('.ui-menu [role="menuitem"]')!
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    expect(toggle.querySelector('.ui-menu__tick svg')).not.toBeNull()
    expect(plain.textContent).toContain('Rule')
    expect(plain.querySelector('.ui-menu__tick')).toBeNull()
    for (const item of [toggle, plain]) expect(item.firstElementChild?.matches('.ui-icon')).toBe(true)

    toggle.click()
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).toBeNull())
    expect(menu.emitted('select')?.at(-1)).toEqual(['underline'])
  })
})

describe('ActionMenu without a trigger of the caller', () => {
  const props = { items: [{ label: 'Edit', value: 'edit' }], label: 'Actions' }

  async function mountWithHost(extra: { busy?: boolean; size?: 'xs' | 'md' } = {}) {
    const host = await mountSuspended(PortalHost, { attachTo: document.body })
    onTestFinished(() => host.unmount())
    const menu = await mountSuspended(ActionMenu, { props: { ...props, ...extra }, attachTo: document.body })
    onTestFinished(() => menu.unmount())
    return menu
  }

  it('draws a small named icon button with the three dots and opens the menu from it', async () => {
    const menu = await mountWithHost()
    const button = menu.get('button')

    expect(button.classes()).toEqual(expect.arrayContaining(['ui-button--icon', 'ui-button--icon-sm']))
    expect(button.attributes('aria-label')).toBe('Actions')
    expect(button.attributes('aria-haspopup')).toBe('menu')
    expect(menu.find('.ui-icon').exists()).toBe(true)

    button.element.focus()
    await button.trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    expect(button.attributes('aria-expanded')).toBe('true')
    document.querySelector('.ui-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await vi.waitFor(() => expect(document.activeElement).toBe(button.element))
  })

  it('takes a size and shows a spinner in place of the dots while busy', async () => {
    const menu = await mountWithHost({ busy: true, size: 'xs' })
    const button = menu.get('button')

    expect(button.classes()).toContain('ui-button--icon-xs')
    expect(button.attributes('aria-busy')).toBe('true')
    expect(menu.find('.ui-spinner').exists()).toBe(true)
    expect(menu.find('.ui-icon').exists()).toBe(false)
  })
})

describe('ActionMenu while busy', () => {
  const props = { items: [{ label: 'Edit', value: 'edit' }], label: 'Actions', busy: true }
  const forms = {
    'its own button': {},
    'a button around the default slot': { default: () => 'dots' },
    'a trigger of the caller': { trigger: () => h('button', { type: 'button' }, 'More') },
  }

  describe.each(Object.entries(forms))('with %s', (_, slots) => {
    async function mountBusy() {
      const host = await mountSuspended(PortalHost, { attachTo: document.body })
      onTestFinished(() => host.unmount())
      const menu = await mountSuspended(ActionMenu, { props, slots, attachTo: document.body })
      onTestFinished(() => menu.unmount())
      return menu
    }
    const key = (element: Element, name: string) =>
      element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))

    it('stays focusable, says that it is busy and opens neither by click nor by key', async () => {
      const menu = await mountBusy()
      const button = menu.get('button')
      button.element.focus()

      expect(document.activeElement).toBe(button.element)
      expect(button.attributes('disabled')).toBeUndefined()
      expect(button.attributes('aria-disabled')).toBe('true')
      expect(button.attributes('aria-busy')).toBe('true')

      await button.trigger('click')
      for (const name of ['Enter', ' ', 'ArrowDown']) key(button.element, name)
      await nextTick()
      expect(document.querySelector('.ui-menu')).toBeNull()
      expect(button.attributes('aria-expanded')).toBe('false')
    })

    it('opens again once it is idle', async () => {
      const menu = await mountBusy()
      await menu.setProps({ busy: false })
      const button = menu.get('button')

      expect(button.attributes('aria-disabled')).toBeUndefined()
      key(button.element, 'Enter')
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    })

    it('closes when it gets busy while open and stays closed afterwards', async () => {
      const menu = await mountBusy()
      await menu.setProps({ busy: false })
      key(menu.get('button').element, 'Enter')
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())

      await menu.setProps({ busy: true })
      await vi.waitFor(() => expect(document.querySelector('.ui-menu')).toBeNull())
      await menu.setProps({ busy: false })
      await nextTick()
      expect(document.querySelector('.ui-menu')).toBeNull()
    })
  })
})
