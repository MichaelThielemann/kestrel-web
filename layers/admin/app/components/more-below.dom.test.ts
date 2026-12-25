import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import Dialog from './ui/Dialog.vue'
import Popover from './ui/Popover.vue'
import RenderFailureList from './RenderFailureList.vue'

afterEach(() => { document.body.innerHTML = '' })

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

const hosted = (render: () => ReturnType<typeof h>) => mountSuspended(defineComponent({ setup: () => render }), { attachTo: document.body })

describe('a scrolling window says that there is more below, until its end', () => {
  it('in every dialog', async () => {
    const wrapper = await hosted(() => h(Dialog, { open: true, title: 'History' }, { default: () => h('p', 'long') }))
    expect(await marks('.ui-dialog__body')).toEqual([true, false])
    wrapper.unmount()
  })

  it('in a popover', async () => {
    const wrapper = await hosted(() => h(Popover, { open: true }, { trigger: () => h('button', 'Open'), default: () => h('p', 'long') }))
    expect(await marks('.ui-popover')).toEqual([true, false])
    wrapper.unmount()
  })

  it('in the list of failed blocks', async () => {
    const wrapper = await mountSuspended(RenderFailureList, { props: { failure: { rows: [{ key: 'page', cause: 'Error in the code.' }] } }, attachTo: document.body })
    expect(await marks('.render-failure__list')).toEqual([true, false])
    wrapper.unmount()
  })
})
