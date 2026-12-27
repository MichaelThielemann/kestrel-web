import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
      'onUpdate:modelValue': (value: string) => {
        void wrapper.setProps({ modelValue: value })
      },
      ...props,
    },
    slots,
  })
  return wrapper
}

const press = (el: Element | null | undefined, key: string) =>
  el?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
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
    const wrapper = await mountTabs(
      { orientation: 'vertical', variant: 'tiles' },
      {
        tab: ({ tab, selected: on }: { tab: { id: string; label: string }; selected: boolean }) =>
          h('span', { class: 'tile' }, `${tab.label} ${on ? 'chosen' : 'other'}`),
      },
    )

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual([
      'Focus chosen',
      'Wide other',
      'Square other',
    ])
    expect(wrapper.get('[role="tab"]').attributes('aria-controls')).toBe('tiles-panel-focus')
    wrapper.unmount()
  })

  it('scrolls a focused tab of a horizontal list into view and leaves a vertical list alone', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })
    const calls: string[] = []
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
      calls.push(this.id)
    }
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
    Object.defineProperty(list, 'scrollBy', {
      configurable: true,
      value: (options: ScrollToOptions) => {
        scrolled.push(options.left ?? 0)
      },
    })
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
    const TAB_BOXES: Record<string, [number, number]> = {
      'tiles-tab-focus': [0, 60],
      'tiles-tab-wide': [60, 120],
      'tiles-tab-square': [120, 180],
    }
    const scrolled = new WeakMap<Element, number>()
    const listScroll: number[] = []
    const patched = ['scrollLeft', 'getBoundingClientRect', 'scrollIntoView'] as const
    const originals = new Map(
      patched.map((name) => [
        name,
        Object.getOwnPropertyDescriptor(
          name === 'scrollLeft'
            ? Element.prototype
            : name === 'scrollIntoView'
              ? HTMLElement.prototype
              : Element.prototype,
          name,
        ),
      ]),
    )
    const rect = (left: number, right: number): DOMRect => {
      const box: DOMRect = {
        left,
        right,
        top: 0,
        bottom: 40,
        width: right - left,
        height: 40,
        x: left,
        y: 0,
        toJSON: () => ({}),
      }
      return box
    }

    afterEach(() => {
      listScroll.splice(0)
      for (const name of patched) {
        const target = name === 'scrollIntoView' ? HTMLElement.prototype : Element.prototype
        const original = originals.get(name)
        if (original) Object.defineProperty(target, name, original)
        else Reflect.deleteProperty(target, name)
      }
    })

    it('scrolls only the list to it when the list mounts and whenever the selection changes, and leaves the page where it is', async () => {
      let pageScrolls = 0
      Object.defineProperty(Element.prototype, 'scrollLeft', {
        configurable: true,
        get(this: Element) {
          return scrolled.get(this) ?? 0
        },
        set(this: Element, value: number) {
          scrolled.set(this, value)
          if (this.getAttribute('role') === 'tablist') listScroll.push(value)
        },
      })
      Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
        configurable: true,
        value(this: Element) {
          if (this.getAttribute('role') === 'tablist') return rect(0, 100)
          const box = TAB_BOXES[this.id]
          const offset = scrolled.get(this.closest('[role="tablist"]') ?? this) ?? 0
          return box ? rect(box[0] - offset, box[1] - offset) : rect(0, 0)
        },
      })
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value() {
          pageScrolls += 1
        },
      })
      const before = [window.scrollX, window.scrollY]

      const wrapper = await mountTabs({ variant: 'segmented', modelValue: 'square' })
      expect(listScroll).toEqual([80])

      await wrapper.setProps({ modelValue: 'wide' })
      await nextTick()
      expect(listScroll).toEqual([80, 60])

      await wrapper.setProps({ modelValue: 'focus' })
      await nextTick()
      expect(listScroll).toEqual([80, 60, 0])

      expect(pageScrolls).toBe(0)
      expect([window.scrollX, window.scrollY]).toEqual(before)
      wrapper.unmount()
    })
  })

  it('scrolls the selected tab fully into view when it changes, smoothly unless reduced motion is preferred', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })
    const list = document.querySelector<HTMLElement>('.ui-tabs')!
    const calls: ScrollToOptions[] = []
    list.scrollBy = (options?: ScrollToOptions | number) => {
      if (typeof options === 'object') calls.push(options)
    }
    list.getBoundingClientRect = () => new DOMRect(0, 0, 100, 40)
    document.getElementById('tiles-tab-square')!.getBoundingClientRect = () => new DOMRect(180, 0, 80, 40)

    await wrapper.setProps({ modelValue: 'square' })
    await nextTick()
    await nextTick()
    expect(calls).toHaveLength(1)
    expect(calls[0]!.behavior).toBe('smooth')
    expect(calls[0]!.left).toBeGreaterThan(80)

    const matchMedia = window.matchMedia
    window.matchMedia = (query: string) => ({ ...matchMedia(query), matches: query.includes('reduce') })
    try {
      await wrapper.setProps({ modelValue: 'focus' })
      document.getElementById('tiles-tab-wide')!.getBoundingClientRect = () => new DOMRect(-120, 0, 80, 40)
      await wrapper.setProps({ modelValue: 'wide' })
      await nextTick()
      await nextTick()
      expect(calls.at(-1)!.behavior).toBe('auto')
    } finally {
      window.matchMedia = matchMedia
      wrapper.unmount()
    }
  })

  it('keeps a name of its own in an element that can cut it with an ellipsis', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })

    expect(wrapper.findAll('[role="tab"] > .ui-tabs__text').map((text) => text.text())).toEqual([
      'Focus',
      'Wide',
      'Square',
    ])
    wrapper.unmount()
  })

  it('gives up the room beside the cues rather than leave a wide selected tab cut', async () => {
    const wrapper = await mountTabs({ variant: 'segmented' })
    const list = document.querySelector<HTMLElement>('.ui-tabs')!
    const calls: ScrollToOptions[] = []
    list.scrollBy = (options?: ScrollToOptions | number) => {
      if (typeof options === 'object') calls.push(options)
    }
    list.style.scrollPaddingLeft = '48px'
    list.style.scrollPaddingRight = '48px'
    list.getBoundingClientRect = () => new DOMRect(0, 0, 174, 40)
    document.getElementById('tiles-tab-square')!.getBoundingClientRect = () => new DOMRect(200, 0, 126, 40)

    await wrapper.setProps({ modelValue: 'square' })
    await nextTick()
    await nextTick()

    expect(calls.at(-1)?.left).toBe(176)
    wrapper.unmount()
  })

  it('brings the selected tab into view again when the list changes its size', async () => {
    const resized: (() => void)[] = []
    const observed: Element[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized.push(callback)
        }
        observe(element: Element) {
          observed.push(element)
        }
        disconnect() {}
      },
    )
    try {
      const wrapper = await mountTabs({ variant: 'segmented' })
      const list = document.querySelector<HTMLElement>('.ui-tabs')!
      const calls: ScrollToOptions[] = []
      list.scrollBy = (options?: ScrollToOptions | number) => {
        if (typeof options === 'object') calls.push(options)
      }
      list.getBoundingClientRect = () => new DOMRect(0, 0, 200, 40)
      document.getElementById('tiles-tab-focus')!.getBoundingClientRect = () => new DOMRect(180, 0, 60, 40)

      expect(observed.filter((element) => element.getAttribute('role') === 'tab')).toHaveLength(TABS.length)
      resized.at(-1)!()

      expect(calls.at(-1)).toEqual({ left: 40, behavior: 'auto' })
      wrapper.unmount()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('KestrelUiTabList with a marked tab', () => {
  it('shows an icon and reads the text of the mark as part of the tab name, on that tab only', async () => {
    const wrapper = await mountTabs({
      tabs: [
        { id: 'focus', label: 'Focus' },
        { id: 'wide', label: 'Wide', mark: 'Action needed' },
      ],
    })
    const [plain, marked] = wrapper.findAll('[role="tab"]')
    expect(marked?.find('.ui-badge svg').exists()).toBe(true)
    expect(marked?.text()).toContain('Action needed')
    expect(plain?.find('.ui-badge').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('KestrelUiTabList with a marked tab out of view', () => {
  it('shows the mark on the arrow of the side the tab is on', async () => {
    const wrapper = await mountTabs({
      variant: 'segmented',
      tabs: [
        { id: 'focus', label: 'Focus' },
        { id: 'wide', label: 'Wide', mark: 'Action needed', markTone: 'danger' },
      ],
    })
    const list = document.querySelector<HTMLElement>('.ui-tabs')!
    const geometry = { clientWidth: 100, scrollWidth: 300, scrollLeft: 0 }
    for (const key of ['clientWidth', 'scrollWidth', 'scrollLeft'] as const) {
      Object.defineProperty(list, key, { configurable: true, get: () => geometry[key] })
    }
    const box = (left: number, right: number): DOMRect => ({
      left,
      right,
      top: 0,
      bottom: 40,
      width: right - left,
      height: 40,
      x: left,
      y: 0,
      toJSON: () => ({}),
    })
    let at = 200
    list.getBoundingClientRect = () => box(0, 100)
    list.querySelector<HTMLElement>('.ui-tabs__mark')!.getBoundingClientRect = () => box(at, at + 20)
    const cue = (side: 'start' | 'end') => document.querySelector(`.ui-tabs-frame__cue--${side}`)

    list.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(cue('end')?.querySelector('.ui-badge')?.getAttribute('data-variant')).toBe('danger')

    geometry.scrollLeft = 200
    at = 40
    list.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(cue('start')?.querySelector('.ui-badge')).toBeNull()

    at = -60
    list.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(cue('start')?.querySelector('.ui-badge')).toBeTruthy()
    wrapper.unmount()
  })
})
