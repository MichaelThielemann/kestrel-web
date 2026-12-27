import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import EditorPlacesNotice from './EditorPlacesNotice.vue'

describe('EditorPlacesNotice', () => {
  it('says that its list goes on below, until its end', async () => {
    const wrapper = await mountSuspended(EditorPlacesNotice, {
      props: { places: [{ key: '/a', where: 'Title' }], lead: 'Lead', cleared: 'Done', open: 1 },
      attachTo: document.body,
    })
    const list = wrapper.get<HTMLElement>('.editor__limits-places').element
    Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 300 })
    Object.defineProperty(list, 'clientHeight', { configurable: true, value: 100 })
    const at = async (scrollTop: number) => {
      list.scrollTop = scrollTop
      list.dispatchEvent(new Event('scroll'))
      await nextTick()
      return [list.hasAttribute('data-above'), list.hasAttribute('data-more')]
    }
    expect([await at(0), await at(100), await at(200)]).toEqual([
      [false, true],
      [true, true],
      [true, false],
    ])
    wrapper.unmount()
  })
})
