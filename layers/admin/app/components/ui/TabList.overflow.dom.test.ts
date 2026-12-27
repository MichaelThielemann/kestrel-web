import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import TabList from './TabList.vue'

const TABS = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((id) => ({ id, label: id }))
const TAB_WIDTH = 100
const TRIGGER_WIDTH = 60
const RESERVE_WIDTH = 40

const originals = {
  clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
  offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
  getBoundingClientRect: Object.getOwnPropertyDescriptor(Element.prototype, 'getBoundingClientRect'),
  scrollWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth'),
}

function rect(left: number, right: number): DOMRect {
  return { left, right, top: 0, bottom: 40, width: right - left, height: 40, x: left, y: 0, toJSON: () => ({}) }
}

function offset(el: HTMLElement, labels: Record<string, number>): number {
  if (el.classList.contains('ui-tabs__more')) return TRIGGER_WIDTH
  if (el.classList.contains('ui-tabs__label')) return labels[el.textContent ?? ''] ?? 0
  return el.classList.contains('ui-tabs__more-face') || el.classList.contains('ui-tabs__more-reserve')
    ? RESERVE_WIDTH
    : 0
}

function laidOut(frameWidth: number, labels: Record<string, number>) {
  Object.defineProperty(Element.prototype, 'clientWidth', {
    configurable: true,
    get(this: Element) {
      return this.classList.contains('ui-tabs-frame') ? frameWidth : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return offset(this, labels)
    },
  })
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    value(this: HTMLElement) {
      const index = TABS.findIndex((tab) => tab.id === this.dataset.tab)
      if (index >= 0) return rect(index * TAB_WIDTH, (index + 1) * TAB_WIDTH)
      return rect(0, TABS.length * TAB_WIDTH)
    },
  })
}

async function mountRow(frameWidth: number, props: Record<string, unknown> = {}, labels: Record<string, number> = {}) {
  laidOut(frameWidth, labels)
  const wrapper = await mountSuspended(TabList, {
    attachTo: document.body,
    props: {
      tabs: TABS,
      modelValue: 'alpha',
      idPrefix: 'row',
      label: 'Sections',
      overflow: 'menu',
      'onUpdate:modelValue': (value: string) => {
        void wrapper.setProps({ modelValue: value })
      },
      ...props,
    },
  })
  await nextTick()
  await nextTick()
  return wrapper
}

const moved = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[role="tab"][data-overflow]'), (tab) => tab.dataset.tab)
const trigger = () => document.querySelector<HTMLElement>('.ui-tabs__more')

afterEach(() => {
  for (const [target, name, key] of [
    [Element.prototype, 'clientWidth', 'clientWidth'],
    [HTMLElement.prototype, 'offsetWidth', 'offsetWidth'],
    [Element.prototype, 'getBoundingClientRect', 'getBoundingClientRect'],
    [Element.prototype, 'scrollWidth', 'scrollWidth'],
  ] as const) {
    const original = originals[key]
    if (original) Object.defineProperty(target, name, original)
    else Reflect.deleteProperty(target, name)
  }
})

describe('KestrelUiTabList with overflow="menu"', () => {
  it('keeps every tab when the row is wide enough and leaves the menu trigger idle', async () => {
    const wrapper = await mountRow(520)

    expect(moved()).toEqual([])
    expect(trigger()?.hasAttribute('data-idle')).toBe(true)
    wrapper.unmount()
  })

  it('moves the tabs that reach into the room of the menu trigger', async () => {
    const wrapper = await mountRow(350)

    expect(moved()).toEqual(['gamma', 'delta', 'epsilon'])
    expect(
      Array.from(document.querySelectorAll('[role="tab"][data-overflow]'), (tab) => tab.hasAttribute('inert')),
    ).toEqual([true, true, true])
    expect(trigger()?.hasAttribute('data-idle')).toBe(false)
    expect(trigger()?.getAttribute('aria-label')).toBe('Other sections')
    expect(trigger()?.hasAttribute('data-current')).toBe(false)
    wrapper.unmount()
  })

  it('moves the same tabs whichever tab is selected', async () => {
    const wrapper = await mountRow(350)
    const first = moved()

    await wrapper.setProps({ modelValue: 'beta' })
    await nextTick()
    expect(moved()).toEqual(first)
    await wrapper.setProps({ modelValue: 'epsilon' })
    await nextTick()
    expect(moved()).toEqual(first)
    wrapper.unmount()
  })

  it('shows a selected tab that moved on the trigger, and keeps the row reachable by keyboard', async () => {
    const wrapper = await mountRow(350, { modelValue: 'delta' })

    expect(trigger()?.hasAttribute('data-current')).toBe(true)
    expect(trigger()?.getAttribute('aria-label')).toBe('Other sections: delta')
    expect(trigger()?.querySelector('.ui-tabs__more-label')?.textContent).toBe('delta')
    const stops = Array.from(
      document.querySelectorAll<HTMLElement>('[role="tab"]'),
      (tab) => `${tab.dataset.tab}:${tab.getAttribute('tabindex')}`,
    )
    expect(stops).toEqual(['alpha:0', 'beta:-1', 'gamma:-1', 'delta:-1', 'epsilon:-1'])
    wrapper.unmount()
  })

  it('cycles the arrow keys through the tabs that stayed in the row', async () => {
    const wrapper = await mountRow(350, { modelValue: 'beta' })

    document
      .getElementById('row-tab-beta')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    await nextTick()
    await nextTick()
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.id).toBe('row-tab-alpha')
    document
      .getElementById('row-tab-alpha')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }))
    await nextTick()
    await nextTick()
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.id).toBe('row-tab-beta')
    wrapper.unmount()
  })

  it('reserves the width of the selected weight in every tab label', async () => {
    const wrapper = await mountRow(520)

    expect(
      Array.from(document.querySelectorAll('.ui-tabs__label'), (label) => label.getAttribute('data-label')),
    ).toEqual(TABS.map((tab) => tab.label))
    wrapper.unmount()
  })

  it('leaves the menu trigger room for the widest tab name it may have to show', async () => {
    const wrapper = await mountRow(370, {}, { delta: 120 })

    expect(moved()).toEqual(['gamma', 'delta', 'epsilon'])
    wrapper.unmount()
  })

  it('counts the whole reserved name although the trigger is squeezed where it stands', async () => {
    Object.defineProperty(Element.prototype, 'scrollWidth', {
      configurable: true,
      get(this: Element) {
        return this.classList.contains('ui-tabs__more-reserve') ? 90 : 0
      },
    })
    const wrapper = await mountRow(370)

    expect(moved()).toEqual(['gamma', 'delta', 'epsilon'])
    wrapper.unmount()
  })

  it('scrolls instead of using a menu by default', async () => {
    const wrapper = await mountRow(350, { overflow: undefined })

    expect(moved()).toEqual([])
    expect(trigger()).toBeNull()
    wrapper.unmount()
  })
})

describe('KestrelUiTabList with marked tabs in the menu', () => {
  const marked = (...ids: string[]) =>
    TABS.map((tab) => ({ ...tab, mark: ids.includes(tab.id) ? 'Action needed' : undefined }))
  const name = () => trigger()?.getAttribute('aria-label')
  const own = () => trigger()?.querySelector('.ui-tabs__more-own')
  const count = () => trigger()?.querySelector('.ui-tabs__more-count')

  it('names the hidden marked tabs apart from the selected one', async () => {
    const wrapper = await mountRow(350, { tabs: marked('delta', 'epsilon'), modelValue: 'gamma' })
    expect(name()).toBe('Other sections: gamma, 2 (Action needed): delta, epsilon')
    expect(own()).toBeFalsy()
    expect(count()?.textContent).toContain('2')
    wrapper.unmount()
  })

  it('shows the mark of the selected tab beside its name and counts the other marked ones', async () => {
    const wrapper = await mountRow(350, { tabs: marked('gamma', 'epsilon'), modelValue: 'gamma' })
    expect(name()).toBe('Other sections: gamma, 1 (Action needed): epsilon. gamma: Action needed')
    expect(own()).toBeTruthy()
    expect(count()?.textContent).toContain('1')
    wrapper.unmount()
  })

  it('names the marked tabs in the menu while a tab of the row is selected', async () => {
    const wrapper = await mountRow(350, { tabs: marked('delta', 'epsilon') })
    expect(name()).toBe('Other sections, 2 (Action needed): delta, epsilon')
    wrapper.unmount()
  })

  it('keeps the room of the marks while every marked tab is in the row', async () => {
    const wrapper = await mountRow(350, { tabs: marked('alpha') })
    expect(trigger()?.hasAttribute('data-mark')).toBe(true)
    expect(name()).toBe('Other sections')
    expect(count()).toBeFalsy()
    wrapper.unmount()
  })

  it('keeps the count of the others outside the part the underline of the selected tab spans', async () => {
    const wrapper = await mountRow(350, { tabs: marked('gamma', 'epsilon'), modelValue: 'gamma' })
    const name = trigger()?.querySelector('.ui-tabs__more-name')
    expect(name?.textContent).toContain('gamma')
    expect(own() && name?.contains(own()!)).toBe(true)
    expect(count() && !name?.contains(count()!)).toBe(true)
    wrapper.unmount()
  })
})
