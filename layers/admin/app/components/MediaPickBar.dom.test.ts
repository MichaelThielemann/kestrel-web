import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import MediaPickBar from './MediaPickBar.vue'

describe('MediaPickBar', () => {
  it('keeps the confirm and cancel buttons together, apart from the count', async () => {
    const wrapper = await mountSuspended(MediaPickBar, {
      props: { count: 2, blocked: false, confirming: false, refusal: '' },
    })
    const buttons = wrapper.find('.media-pick-bar__buttons')
    expect(buttons.findAll('button')).toHaveLength(2)
    expect(wrapper.find('.media-pick-bar__count').text()).not.toBe('')
    expect(wrapper.find('.media-pick-bar__count').element.closest('.media-pick-bar__buttons')).toBeNull()
  })

  it('disables the confirm button without a selection', async () => {
    const wrapper = await mountSuspended(MediaPickBar, {
      props: { count: 0, blocked: false, confirming: false, refusal: '' },
    })
    expect(wrapper.findAll('.media-pick-bar__buttons button').at(-1)?.attributes('disabled')).toBeDefined()
  })
})
