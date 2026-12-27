import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import PathText from './PathText.vue'

describe('PathText', () => {
  it('keeps the text of the path and offers a break only after a slash that follows a name', async () => {
    const wrapper = await mountSuspended(PathText, { props: { path: '/ueber-uns/unser-team' } })
    expect(wrapper.text()).toBe('/ueber-uns/unser-team')
    expect(wrapper.findAll('.path-text__part').map((part) => part.text())).toEqual(['/ueber-uns/', 'unser-team'])
    expect(wrapper.findAll('wbr')).toHaveLength(2)
    wrapper.unmount()
  })

  it('keeps the scheme and the host of an external address together', async () => {
    const wrapper = await mountSuspended(PathText, { props: { path: 'https://example.org/shop/offers' } })
    expect(wrapper.text()).toBe('https://example.org/shop/offers')
    expect(wrapper.findAll('.path-text__part').map((part) => part.text())).toEqual([
      'https://example.org/',
      'shop/',
      'offers',
    ])
    wrapper.unmount()
  })

  it('does not split the root path', async () => {
    const wrapper = await mountSuspended(PathText, { props: { path: '/' } })
    expect(wrapper.findAll('.path-text__part').map((part) => part.text())).toEqual(['/'])
    wrapper.unmount()
  })
})
