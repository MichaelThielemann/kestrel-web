import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref, vShow, withDirectives } from 'vue'
import Separator from './Separator.vue'

describe('Separator', () => {
  it('is decorative, vertical, of the page head size and never focusable by default', async () => {
    const wrapper = await mountSuspended(Separator)
    const line = wrapper.get('.ui-separator')
    expect(line.attributes('aria-hidden')).toBe('true')
    expect(line.attributes('role')).toBeUndefined()
    expect(line.attributes('tabindex')).toBeUndefined()
    expect(line.classes()).toEqual(expect.arrayContaining(['ui-separator--vertical', 'ui-separator--md']))
    wrapper.unmount()
  })

  it('takes the role of a separator only on request', async () => {
    const wrapper = await mountSuspended(Separator, { props: { semantic: true, size: 'sm' as const } })
    const line = wrapper.get('.ui-separator')
    expect(line.attributes('role')).toBe('separator')
    expect(line.attributes('aria-orientation')).toBe('vertical')
    expect(line.attributes('aria-hidden')).toBeUndefined()
    expect(line.classes()).toContain('ui-separator--sm')
    wrapper.unmount()
  })

  it('takes what follows it as a group, so that the line wraps with it instead of ending a row', async () => {
    const bar = defineComponent({
      render: () =>
        h('div', [
          h('button', 'a'),
          h(Separator, { size: 'sm' }, { default: () => [h('button', 'b'), h('button', 'c')] }),
        ]),
    })
    const wrapper = await mountSuspended(bar, { attachTo: document.body })
    const group = wrapper.get('.ui-separator-group')
    expect(group.findAll('button').map((button) => button.text())).toEqual(['b', 'c'])
    expect(group.classes()).toContain('ui-separator-group--sm')
    expect(group.attributes('aria-hidden')).toBeUndefined()
    expect(wrapper.find('.ui-separator').exists()).toBe(false)
    wrapper.unmount()
  })

  it('does not show first, last or double when the neighbours fold away', async () => {
    const shown = ref({ a: true, b: true, c: true })
    const item = (name: 'a' | 'b' | 'c') =>
      withDirectives(h('span', { style: 'display: contents' }, [h('button', name)]), [[vShow, shown.value[name]]])
    const bar = defineComponent({
      render: () =>
        h('div', [
          item('a'),
          h(Separator),
          item('b'),
          h(Separator),
          item('c'),
          h('span', { style: 'position: absolute' }, 'hint'),
        ]),
    })
    const wrapper = await mountSuspended(bar, { attachTo: document.body })
    const visible = () => wrapper.findAll('.ui-separator').map((line) => line.attributes('data-dangling') === undefined)
    async function fold(next: Partial<typeof shown.value>) {
      shown.value = { a: true, b: true, c: true, ...next }
      await flushPromises()
    }

    await flushPromises()
    expect(visible()).toEqual([true, true])
    await fold({ a: false })
    expect(visible()).toEqual([false, true])
    await fold({ c: false })
    expect(visible()).toEqual([true, false])
    await fold({ b: false })
    expect(visible()).toEqual([true, false])
    await fold({ a: false, b: false })
    expect(visible()).toEqual([false, false])
    await fold({})
    expect(visible()).toEqual([true, true])
    wrapper.unmount()
  })
})
