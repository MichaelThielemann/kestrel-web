import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { h, nextTick } from 'vue'
import TabList, { type TabListItem } from './TabList.vue'

const TABS: TabListItem[] = [
  { id: 'focus', label: 'Focus' },
  { id: 'wide', label: 'Wide' },
  { id: 'square', label: 'Square' },
]

async function mountTabs(props: Record<string, unknown> = {}, slots: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(TabList, {
    attachTo: document.body,
    props: {
      tabs: TABS,
      modelValue: 'focus',
      idPrefix: 'tiles',
      label: 'Tiles',
      'onUpdate:modelValue': (value: string) => { void wrapper.setProps({ modelValue: value }) },
      ...props,
    },
    slots,
  })
  return wrapper
}

const press = (el: Element | null | undefined, key: string) => el?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
const selected = () => document.querySelector('[role="tab"][aria-selected="true"]')

describe('KestrelUiTabList', () => {
  it('moves through vertical tiles with the up and down keys, Home and End', async () => {
    const wrapper = await mountTabs({ orientation: 'vertical', variant: 'tiles' })

    const list = wrapper.get('[role="tablist"]')
    expect(list.attributes('aria-orientation')).toBe('vertical')
    expect(list.classes()).toContain('ui-tabs--tiles')
    press(selected(), 'ArrowDown')
    await nextTick()
    await nextTick()
    expect(selected()?.id).toBe('tiles-tab-wide')
    expect(document.activeElement).toBe(selected())
    press(selected(), 'ArrowUp')
    await nextTick()
    await nextTick()
    expect(selected()?.id).toBe('tiles-tab-focus')
    press(selected(), 'End')
    await nextTick()
    await nextTick()
    expect(selected()?.id).toBe('tiles-tab-square')
    press(selected(), 'Home')
    await nextTick()
    await nextTick()
    expect(selected()?.id).toBe('tiles-tab-focus')
    press(selected(), 'ArrowRight')
    await nextTick()
    await nextTick()
    expect(selected()?.id).toBe('tiles-tab-wide')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
    wrapper.unmount()
  })

  it('ignores the up and down keys when horizontal', async () => {
    const wrapper = await mountTabs()

    expect(wrapper.get('[role="tablist"]').attributes('aria-orientation')).toBeUndefined()
    press(selected(), 'ArrowDown')
    await nextTick()
    expect(selected()?.id).toBe('tiles-tab-focus')
    wrapper.unmount()
  })

  it('names each tile tab by the content of its slot', async () => {
    const wrapper = await mountTabs({ orientation: 'vertical', variant: 'tiles' }, {
      tab: ({ tab, selected: on }: { tab: { id: string, label: string }, selected: boolean }) => h('span', { class: 'tile' }, `${tab.label} ${on ? 'chosen' : 'other'}`),
    })

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Focus chosen', 'Wide other', 'Square other'])
    expect(wrapper.get('[role="tab"]').attributes('aria-controls')).toBe('tiles-panel-focus')
    wrapper.unmount()
  })

  it('scrolls a focused tab of a horizontal list into view and leaves a vertical list alone', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })
    const calls: string[] = []
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function scrollIntoView() { calls.push(this.id) }
    try {
      document.getElementById('tiles-tab-wide')?.focus()
      expect(calls).toEqual(['tiles-tab-wide'])
      await wrapper.setProps({ orientation: 'vertical' })
      document.getElementById('tiles-tab-square')?.focus()
      expect(calls).toEqual(['tiles-tab-wide'])
    } finally {
      HTMLElement.prototype.scrollIntoView = original
      wrapper.unmount()
    }
  })

  it('marks the edges of a horizontal list that has more tabs beyond them', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })
    const list = document.querySelector<HTMLElement>('.ui-tabs')
    expect(list).not.toBeNull()
    const geometry = { clientWidth: 100, scrollWidth: 300, scrollLeft: 0 }
    for (const key of ['clientWidth', 'scrollWidth', 'scrollLeft'] as const) {
      Object.defineProperty(list, key, { configurable: true, get: () => geometry[key] })
    }
    list?.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(list?.hasAttribute('data-fade-end')).toBe(true)
    expect(list?.hasAttribute('data-fade-start')).toBe(false)

    geometry.scrollLeft = 100
    list?.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(list?.hasAttribute('data-fade-start')).toBe(true)
    expect(list?.hasAttribute('data-fade-end')).toBe(true)

    geometry.scrollLeft = 200
    list?.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(list?.hasAttribute('data-fade-end')).toBe(false)
    wrapper.unmount()
  })

  it('shows a scroll cue on each edge with tabs beyond it, which pages the list along when pressed', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })
    const list = document.querySelector<HTMLElement>('.ui-tabs')!
    const geometry = { clientWidth: 100, scrollWidth: 300, scrollLeft: 0 }
    for (const key of ['clientWidth', 'scrollWidth', 'scrollLeft'] as const) {
      Object.defineProperty(list, key, { configurable: true, get: () => geometry[key] })
    }
    const scrolled: number[] = []
    Object.defineProperty(list, 'scrollBy', { configurable: true, value: (options: ScrollToOptions) => { scrolled.push(options.left ?? 0) } })
    list.dispatchEvent(new Event('scroll'))
    await nextTick()

    expect(document.querySelector('.ui-tabs-frame__cue--start')).toBeNull()
    const end = document.querySelector<HTMLButtonElement>('.ui-tabs-frame__cue--end')!
    expect(end.getAttribute('aria-hidden')).toBe('true')
    expect(end.tabIndex).toBe(-1)
    end.click()
    expect(scrolled).toEqual([75])

    geometry.scrollLeft = 200
    list.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(document.querySelector('.ui-tabs-frame__cue--end')).toBeNull()
    document.querySelector<HTMLButtonElement>('.ui-tabs-frame__cue--start')!.click()
    expect(scrolled).toEqual([75, -75])
    wrapper.unmount()
  })
  describe('the selected tab', () => {
    const revealed: string[] = []
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')

    afterEach(() => {
      revealed.splice(0)
      if (original) Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', original)
      else Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    })

    it('comes into view in a scrolling list when the list mounts and whenever the selection changes', async () => {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value(this: HTMLElement, options: ScrollIntoViewOptions) {
          if (this.getAttribute('role') === 'tab') revealed.push(`${this.id} ${options.inline ?? ''} ${options.block ?? ''}`)
        },
      })
      const wrapper = await mountTabs({ variant: 'segmented', modelValue: 'square' })
      expect(revealed).toEqual(['tiles-tab-square nearest nearest'])

      await wrapper.setProps({ modelValue: 'wide' })
      await nextTick()
      expect(revealed).toEqual(['tiles-tab-square nearest nearest', 'tiles-tab-wide nearest nearest'])
      wrapper.unmount()
    })
  })
})
