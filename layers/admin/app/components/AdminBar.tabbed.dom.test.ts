import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { h, nextTick } from 'vue'
import AdminBar from './AdminBar.vue'

const originals = {
  clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
  offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
}

const primary = 200

function room(available: number, natural: number) {
  Object.defineProperty(Element.prototype, 'clientWidth', {
    configurable: true,
    get(this: Element) { return this.classList.contains('admin-bar__actions') ? available : 0 },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (this.classList.contains('admin-bar__secondary')) return natural
      return this.classList.contains('admin-bar__primary') ? primary : 0
    },
  })
}

const items = [{ label: 'Undo', value: 'undo' }, { label: 'Redo', value: 'redo', disabled: true }]

async function mountBar(available: number, natural: number, props: Record<string, unknown> = {}) {
  room(available, natural)
  const wrapper = await mountSuspended(AdminBar, {
    attachTo: document.body,
    props: { title: 'System', tabbed: true, moreItems: items, ...props },
    slots: {
      tabs: () => 'tabs',
      secondary: () => h('button', { type: 'button' }, 'Undo'),
      default: () => h('button', { type: 'button' }, 'Save'),
      context: () => 'Core 7.0.0',
    },
  })
  await nextTick()
  await nextTick()
  return wrapper
}

afterEach(() => {
  for (const [target, name] of [[Element.prototype, 'clientWidth'], [HTMLElement.prototype, 'offsetWidth']] as const) {
    const original = originals[name]
    if (original) Object.defineProperty(target, name, original)
    else Reflect.deleteProperty(target, name)
  }
})

describe('KestrelAdminBar, tabbed', () => {
  it('keeps every action inline while they fit after the tabs', async () => {
    const wrapper = await mountBar(500, 80)

    expect(wrapper.find('.admin-bar--tabbed').exists()).toBe(true)
    expect(wrapper.get('.admin-bar__actions').attributes('data-collapsed')).toBeUndefined()
    expect(wrapper.get('.admin-bar__secondary').attributes('inert')).toBeUndefined()
    expect(wrapper.find('.admin-bar__more').exists()).toBe(false)
    wrapper.unmount()
  })

  it('moves only the secondary actions behind the menu and keeps the primary action in view', async () => {
    const wrapper = await mountBar(250, 80)

    expect(wrapper.get('.admin-bar__actions').attributes('data-collapsed')).toBe('true')
    expect(wrapper.get('.admin-bar__secondary').attributes('inert')).toBeDefined()
    expect(wrapper.get('.admin-bar__primary').attributes('inert')).toBeUndefined()
    expect(wrapper.get('.admin-bar__primary').text()).toBe('Save')
    expect(wrapper.get('.admin-bar__more').attributes('aria-label')).toBe('More actions')
    wrapper.unmount()
  })

  it('never builds a menu for a single entry', async () => {
    const wrapper = await mountBar(250, 80, { moreItems: [items[0]] })

    expect(wrapper.find('.admin-bar__more').exists()).toBe(false)
    expect(wrapper.get('.admin-bar__actions').attributes('data-collapsed')).toBeUndefined()
    wrapper.unmount()
  })

  it('never collapses without a menu to collapse into', async () => {
    const wrapper = await mountBar(250, 80, { moreItems: undefined })

    expect(wrapper.find('.admin-bar__more').exists()).toBe(false)
    expect(wrapper.get('.admin-bar__actions').attributes('data-collapsed')).toBeUndefined()
    wrapper.unmount()
  })

  it('puts the context in the end group, ahead of the actions', async () => {
    const wrapper = await mountBar(500, 80)

    expect(wrapper.find('.admin-bar__head .admin-bar__context').exists()).toBe(false)
    const end = wrapper.get('.admin-bar__end').element
    expect(Array.from(end.children, (child) => child.className.split(' ')[0])).toEqual(['admin-bar__context', 'admin-bar__actions', 'admin-account__trigger'])
    wrapper.unmount()
  })
})
