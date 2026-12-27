import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { h } from 'vue'
import RowList from './RowList.vue'

const rows = () => [h('li', 'First'), h('li', 'Second')]

describe('KestrelUiRowList', () => {
  it('is an unordered list that keeps its list semantics without markers', async () => {
    const wrapper = await mountSuspended(RowList, { slots: { default: rows } })

    expect(wrapper.element).toBeInstanceOf(HTMLUListElement)
    expect(wrapper.attributes('role')).toBe('list')
    expect(wrapper.findAll('li').map((row) => row.text())).toEqual(['First', 'Second'])
  })

  it('is an ordered list where the order of the rows says something', async () => {
    const wrapper = await mountSuspended(RowList, { props: { ordered: true }, slots: { default: rows } })

    expect(wrapper.element).toBeInstanceOf(HTMLOListElement)
  })

  it('hands the attributes of a scrolling list to the list itself', async () => {
    const wrapper = await mountSuspended(RowList, {
      attrs: { tabindex: '0', 'aria-label': 'Files' },
      slots: { default: rows },
    })

    expect(wrapper.attributes('tabindex')).toBe('0')
    expect(wrapper.attributes('aria-label')).toBe('Files')
  })

  it('draws no line between its rows when plain', async () => {
    const plain = await mountSuspended(RowList, { props: { plain: true }, slots: { default: rows } })
    const lined = await mountSuspended(RowList, { slots: { default: rows } })

    expect(plain.classes()).toContain('ui-row-list--plain')
    expect(lined.classes()).not.toContain('ui-row-list--plain')
  })
})
