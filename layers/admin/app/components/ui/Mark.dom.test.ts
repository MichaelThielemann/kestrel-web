import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { MARK_TILT, markCuts } from '../../utils/kestrel-mark'
import Mark from './Mark.vue'

describe('Mark', () => {
  it('draws the cut for its size as path elements in currentColor', async () => {
    for (const [size, cut] of [
      [16, 'small'],
      [24, 'medium'],
      [32, 'standard'],
    ] as const) {
      const wrapper = await mountSuspended(Mark, { props: { size } })
      const paths = wrapper.findAll('path')
      expect(paths).toHaveLength(markCuts[cut].length)
      expect(paths.map((path) => path.attributes('d'))).toEqual(markCuts[cut].map((shape) => shape.d))
      expect(paths.every((path) => path.attributes('fill') === 'currentColor')).toBe(true)
    }
  })

  it('is hidden from assistive technology without a label and an image with one', async () => {
    const plain = await mountSuspended(Mark)
    expect(plain.find('svg').attributes('aria-hidden')).toBe('true')
    const labelled = await mountSuspended(Mark, { props: { label: 'Kestrel' } })
    expect(labelled.find('svg').attributes('role')).toBe('img')
    expect(labelled.find('svg').attributes('aria-label')).toBe('Kestrel')
  })
  it('wraps the shapes in the shared tilt and puts each wing in its own group so the wings can beat on their own', async () => {
    const wrapper = await mountSuspended(Mark, { props: { size: 32, busy: true } })
    expect(wrapper.get('svg > g').attributes('transform')).toBe(MARK_TILT)
    expect(wrapper.findAll('path').filter((path) => path.attributes('transform')?.includes(MARK_TILT))).toHaveLength(0)
    expect(wrapper.get('.ui-mark__wing-right').findAll('path')).toHaveLength(1)
    expect(wrapper.get('.ui-mark__wing-left').findAll('path')).toHaveLength(1)
    expect(wrapper.get('.ui-mark__wing-right').attributes('transform')).toBeUndefined()
    expect(wrapper.get('svg').classes()).toContain('ui-mark--busy')
  })

  it('does not beat unless it is busy', async () => {
    const wrapper = await mountSuspended(Mark)
    expect(wrapper.get('svg').classes()).not.toContain('ui-mark--busy')
  })
})
