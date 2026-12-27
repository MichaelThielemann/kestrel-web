import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import UiRichtext from './Richtext.vue'

const originals = {
  clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
  offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
  rect: Element.prototype.getBoundingClientRect,
}

const BLOCK = 92
const STEP = 28
const ITEM = 26

function rowOf(width: number) {
  Object.defineProperty(Element.prototype, 'clientWidth', {
    configurable: true,
    get(this: Element) {
      return this.classList.contains('ui-rt-toolbar__row') ? width : 0
    },
  })
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('ui-rt-toolbar__block') ? BLOCK : 0
    },
  })
  Element.prototype.getBoundingClientRect = function box(this: Element) {
    const index = this.parentElement?.classList.contains('ui-rt-toolbar__strip')
      ? Array.from(this.parentElement.children).indexOf(this)
      : -1
    const left = index < 0 ? 0 : index * STEP
    const right = index < 0 ? 0 : left + ITEM
    return { left, right, top: 0, bottom: 0, width: right - left, height: 0, x: left, y: 0, toJSON: () => ({}) }
  }
}

async function mountRow(width: number) {
  rowOf(width)
  const wrapper = await mountSuspended(UiRichtext, {
    props: { modelValue: '<p>x</p>', locale: 'en' },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.findAll('.ui-rt-toolbar__strip [data-item]').length).toBeGreaterThan(0))
  await vi.waitFor(() => expect(wrapper.find('.ui-rt-toolbar__strip').exists()).toBe(true))
  return wrapper
}

afterEach(() => {
  for (const [target, name] of [
    [Element.prototype, 'clientWidth'],
    [HTMLElement.prototype, 'offsetWidth'],
  ] as const) {
    const original = originals[name]
    if (original) Object.defineProperty(target, name, original)
    else Reflect.deleteProperty(target, name)
  }
  Element.prototype.getBoundingClientRect = originals.rect
})

describe('ui/Richtext toolbar in a mounted row', () => {
  it('keeps every format in the row, with the internal link button reporting its panel, when the row is wide', async () => {
    const wrapper = await mountRow(1200)
    await vi.waitFor(() => expect(wrapper.findAll('.ui-rt-toolbar__strip [data-overflow]')).toHaveLength(0))
    expect(wrapper.find('.ui-rt-toolbar__more').exists()).toBe(false)

    const internal = wrapper.get('button[aria-label="Internal link"]')
    expect(internal.attributes('aria-expanded')).toBe('false')
    expect(internal.attributes('aria-pressed')).toBe('false')
    await internal.trigger('click')
    const panel = wrapper.get('.ui-rt-toolbar__link--internal')
    expect(internal.attributes('aria-expanded')).toBe('true')
    expect(internal.attributes('aria-controls')).toBe(panel.attributes('id'))
  })

  it('moves the formats that do not fit behind the More button and marks it expanded while their panel is open', async () => {
    const wrapper = await mountRow(267)
    await vi.waitFor(() => expect(wrapper.findAll('.ui-rt-toolbar__strip [data-overflow]').length).toBeGreaterThan(0))
    const hidden = wrapper
      .findAll('.ui-rt-toolbar__strip [data-overflow]')
      .map((button) => button.attributes('aria-label'))
    expect(hidden).toContain('Internal link')
    expect(hidden).not.toContain('Bold')
    const more = wrapper.get('.ui-rt-toolbar__more')
    expect(more.attributes('aria-expanded')).not.toBe('true')
    expect(more.classes()).not.toContain('rt-on')

    await wrapper.get('button[aria-label="Internal link"]').trigger('click')
    const panel = wrapper.get('.ui-rt-toolbar__link--internal')
    expect(more.attributes('aria-expanded')).not.toBe('true')
    expect(more.classes()).toContain('rt-on')
    expect(panel.attributes('role')).toBe('group')
    expect(wrapper.get(`#${panel.attributes('aria-labelledby')}`).text()).toBe('Internal link')
    expect(wrapper.get('[role="status"].ui-rt-toolbar__live').text()).toBe('Internal link panel opened')
  })
})
