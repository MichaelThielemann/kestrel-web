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

  it('does not split the root path', async () => {
    const wrapper = await mountSuspended(PathText, { props: { path: '/' } })
    expect(wrapper.findAll('.path-text__part').map((part) => part.text())).toEqual(['/'])
    wrapper.unmount()
  })
})
