import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import FactList from './FactList.vue'

const facts = () => [h('dt', 'Type'), h('dd', 'PNG'), h('div', [h('dt', 'Size'), h('dd', '2 MB')])]

describe('KestrelUiFactList', () => {
  it('is a description list of the labels and values it is given, grouped or not', async () => {
    const wrapper = await mountSuspended(FactList, { slots: { default: facts } })

    expect(wrapper.element).toBeInstanceOf(HTMLDListElement)
    expect(wrapper.findAll('dt').map((term) => term.text())).toEqual(['Type', 'Size'])
    expect(wrapper.findAll('dd').map((value) => value.text())).toEqual(['PNG', '2 MB'])
    expect(wrapper.attributes('data-values')).toBeUndefined()
  })

  it('marks a list whose labels need the stronger text colour of a tinted surface', async () => {
    const wrapper = await mountSuspended(FactList, { props: { labels: 'secondary' }, slots: { default: facts } })

    expect(wrapper.attributes('data-labels')).toBe('secondary')
    expect((await mountSuspended(FactList, { slots: { default: facts } })).attributes('data-labels')).toBeUndefined()
  })

  it('marks a list whose values sit at the far edge', async () => {
    const wrapper = await mountSuspended(FactList, { props: { values: 'end' }, slots: { default: facts } })

    expect(wrapper.attributes('data-values')).toBe('end')
  })
})
