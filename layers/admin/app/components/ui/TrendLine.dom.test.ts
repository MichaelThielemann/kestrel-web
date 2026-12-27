import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import TrendLine from './TrendLine.vue'

const props = {
  label: 'Memory',
  summary: 'last 200 MB, at most 300 MB',
  from: 0,
  to: 100,
  top: 400,
  points: [
    { from: 0, at: 20, value: 100 },
    { from: 20, at: 40, value: 200 },
    { from: 80, at: 100, value: 300 },
  ],
  gaps: [{ from: 40, to: 80 }],
  bound: { value: 340, label: '340 MB' },
  ticks: { top: '400 MB', bottom: '0', start: '14:00', end: '15:00' },
}

describe('TrendLine', () => {
  it('is one image whose name says what the curve shows', async () => {
    const wrapper = await mountSuspended(TrendLine, { props })
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toBe('Memory: last 200 MB, at most 300 MB')
    expect(wrapper.get('svg').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('svg').element.closest('[role="img"]')).not.toBeNull()
  })

  it('breaks the line at a gap and marks the stretch, instead of joining it or falling to zero', async () => {
    const wrapper = await mountSuspended(TrendLine, { props })
    expect(wrapper.get('.ui-trend__line').attributes('d')).toBe('M0 75L20 75L40 50M80 25L100 25')
    expect(wrapper.get('.ui-trend__gap').attributes('style')).toBe('left: 40%; width: 40%;')
  })

  it('draws a single value as a point', async () => {
    const wrapper = await mountSuspended(TrendLine, {
      props: { ...props, points: [{ from: 50, at: 50, value: 200 }], gaps: [] },
    })
    expect(wrapper.get('.ui-trend__line').attributes('d')).toBe('M50 50L50 50')
  })

  it('writes the bound at its height and leaves out the top value it would cover', async () => {
    const wrapper = await mountSuspended(TrendLine, { props })
    expect(wrapper.get('.ui-trend__bound').attributes('style')).toBe('bottom: 85%;')
    expect(wrapper.findAll('.ui-trend__tick').map((tick) => tick.text())).toEqual(['340 MB', '0'])
    expect(wrapper.find('.ui-trend__limit').exists()).toBe(false)
    const low = await mountSuspended(TrendLine, { props: { ...props, bound: { value: 200, label: '200 MB' } } })
    expect(low.findAll('.ui-trend__tick').map((tick) => tick.text())).toEqual(['400 MB', '200 MB', '0'])
  })

  it('draws a limit as a line of its own and writes it beside the bound', async () => {
    const wrapper = await mountSuspended(TrendLine, {
      props: {
        ...props,
        top: 420,
        limit: { value: 420, label: '420 MB' },
        bound: { value: 357, label: '357 MB' },
        ticks: { ...props.ticks, top: '420 MB' },
      },
    })
    expect(wrapper.get('.ui-trend__limit').attributes('style')).toBe('bottom: 100%;')
    expect(wrapper.findAll('.ui-trend__tick').map((tick) => tick.text())).toEqual(['420 MB', '357 MB', '0'])
    const over = await mountSuspended(TrendLine, {
      props: {
        ...props,
        top: 600,
        limit: { value: 420, label: '420 MB' },
        bound: undefined,
        ticks: { ...props.ticks, top: '600 MB' },
      },
    })
    expect(over.findAll('.ui-trend__tick').map((tick) => tick.text())).toEqual(['600 MB', '420 MB', '0'])
  })

  it('names the point nearest to the pointer and none within a gap', async () => {
    const wrapper = await mountSuspended(TrendLine, { props: { ...props, active: null } })
    const plot = wrapper.get('[role="img"]')
    vi.spyOn(plot.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 96))
    await plot.trigger('pointermove', { clientX: 50 })
    await plot.trigger('pointermove', { clientX: 120 })
    await plot.trigger('pointermove', { clientX: 190 })
    await plot.trigger('pointerleave')
    expect(wrapper.emitted('update:active')).toEqual([[20], [null], [100], [null]])
  })

  it('marks the active point', async () => {
    const wrapper = await mountSuspended(TrendLine, { props: { ...props, active: 40 } })
    expect(wrapper.get('.ui-trend__cursor').attributes('style')).toBe('left: 40%;')
    expect(wrapper.get('.ui-trend__dot').attributes('style')).toBe('left: 40%; bottom: 50%;')
    await wrapper.setProps({ active: null })
    expect(wrapper.find('.ui-trend__cursor').exists()).toBe(false)
  })
})
