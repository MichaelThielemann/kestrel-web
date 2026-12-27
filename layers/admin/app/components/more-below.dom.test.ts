import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import BlockPickerDetails from './BlockPickerDetails.vue'
import Dialog from './ui/Dialog.vue'
import Popover from './ui/Popover.vue'
import RenderFailureList from './RenderFailureList.vue'

afterEach(() => {
  document.body.innerHTML = ''
})

async function marks(selector: string): Promise<[boolean, boolean]> {
  await vi.waitFor(() => expect(document.body.querySelector(selector)).toBeTruthy())
  const element = document.body.querySelector<HTMLElement>(selector)!
  Object.defineProperty(element, 'scrollHeight', { configurable: true, value: 300 })
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: 100 })
  const at = async (scrollTop: number) => {
    element.scrollTop = scrollTop
    element.dispatchEvent(new Event('scroll'))
    await nextTick()
    return element.hasAttribute('data-more')
  }
  await vi.waitFor(async () => expect(await at(0)).toBe(true), { timeout: 2000 }).catch(() => {})
  return [await at(0), await at(200)]
}

const hosted = (render: () => ReturnType<typeof h>) =>
  mountSuspended(defineComponent({ setup: () => render }), { attachTo: document.body })

describe('a scrolling window says that there is more below, until its end', () => {
  it('in every dialog', async () => {
    const wrapper = await hosted(() => h(Dialog, { open: true, title: 'History' }, { default: () => h('p', 'long') }))
    expect(await marks('.ui-dialog__body')).toEqual([true, false])
    wrapper.unmount()
  })

  it('in a popover', async () => {
    const wrapper = await hosted(() =>
      h(Popover, { open: true }, { trigger: () => h('button', 'Open'), default: () => h('p', 'long') }),
    )
    expect(await marks('.ui-popover')).toEqual([true, false])
    wrapper.unmount()
  })

  it('in the details of the block picker', async () => {
    const wrapper = await mountSuspended(BlockPickerDetails, {
      props: { type: { name: 'hero', label: 'Hero', fields: {}, slots: [] }, lang: 'en' },
      attachTo: document.body,
    })
    expect(await marks('.block-picker-details')).toEqual([true, false])
    wrapper.unmount()
  })

  it('in the list of failed blocks', async () => {
    const wrapper = await mountSuspended(RenderFailureList, {
      props: { failure: { rows: [{ key: 'page', cause: 'Error in the code.' }] } },
      attachTo: document.body,
    })
    expect(await marks('.render-failure__list')).toEqual([true, false])
    wrapper.unmount()
  })
})

describe('a field focused under the fade', () => {
  const box = (top: number, bottom: number) => () => new DOMRect(0, top, 100, bottom - top)

  async function focused(by: 'keyboard' | 'pointer'): Promise<number> {
    const wrapper = await hosted(() => h(Dialog, { open: true, title: 'History' }, { default: () => h('input') }))
    await marks('.ui-dialog__body')
    const body = document.body.querySelector<HTMLElement>('.ui-dialog__body')!
    body.scrollTop = 0
    body.dispatchEvent(new Event('scroll'))
    await nextTick()
    const field = body.querySelector('input')!
    body.getBoundingClientRect = box(0, 100)
    field.getBoundingClientRect = box(90, 120)
    const scroll = vi.fn()
    field.scrollIntoView = scroll
    if (by === 'pointer') field.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    wrapper.unmount()
    return scroll.mock.calls.length
  }

  it('is scrolled clear of it when the keyboard moved there', async () => {
    expect(await focused('keyboard')).toBe(1)
  })

  it('stays where the pointer pressed it', async () => {
    expect(await focused('pointer')).toBe(0)
  })
})
