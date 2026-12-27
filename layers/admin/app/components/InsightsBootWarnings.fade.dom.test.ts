import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { holdSystemManager } from '../utils/reason-text'
import InsightsBootWarnings from './InsightsBootWarnings.vue'

describe('InsightsBootWarnings scrolled list', () => {
  afterEach(() => holdSystemManager(false))

  it('says that there is more below, until its end', async () => {
    holdSystemManager(true)
    const wrapper = await mountSuspended(InsightsBootWarnings, {
      props: { warnings: [{ code: 'host-warning', message: 'long' }] },
      attachTo: document.body,
    })
    const element = wrapper.get<HTMLElement>('.insights-warnings__scroll').element
    Object.defineProperty(element, 'scrollHeight', { configurable: true, value: 300 })
    Object.defineProperty(element, 'clientHeight', { configurable: true, value: 100 })
    const at = async (scrollTop: number) => {
      element.scrollTop = scrollTop
      element.dispatchEvent(new Event('scroll'))
      await nextTick()
      return element.hasAttribute('data-more')
    }
    expect([await at(0), await at(200)]).toEqual([true, false])
    wrapper.unmount()
  })
})
