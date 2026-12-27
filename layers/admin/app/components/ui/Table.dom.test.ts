import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import Table from './Table.vue'

const heads = ref(['Titel', 'Status'])

const Host = defineComponent({
  props: { stack: { type: Boolean, default: false } },
  setup(props) {
    return () =>
      h(
        Table,
        { stack: props.stack },
        {
          head: () => heads.value.map((label) => h('th', { scope: 'col' }, label)),
          body: () => [
            h('tr', [h('td', 'Über uns'), h('td', 'Entwurf')]),
            h('tr', [h('td', { colspan: 2 }, 'Keine weiteren Seiten')]),
          ],
        },
      )
  },
})

describe('KestrelUiTable', () => {
  it('labels each cell with its column header when it stacks', async () => {
    heads.value = ['Titel', 'Status']
    const wrapper = await mountSuspended(Host, { props: { stack: true } })

    expect(wrapper.get('table').classes()).toContain('ui-table--stack')
    const cells = wrapper.findAll('td')
    expect(cells.map((cell) => cell.attributes('data-label'))).toEqual(['Titel', 'Status', undefined])
    wrapper.unmount()
  })

  it('follows a changed header text', async () => {
    heads.value = ['Titel', 'Status']
    const wrapper = await mountSuspended(Host, { props: { stack: true } })

    heads.value = ['Title', 'State']
    await nextTick()

    expect(wrapper.findAll('td').map((cell) => cell.attributes('data-label'))).toEqual(['Title', 'State', undefined])
    wrapper.unmount()
  })

  it('sets no labels and no stack class by default', async () => {
    const wrapper = await mountSuspended(Host)

    expect(wrapper.get('table').classes()).not.toContain('ui-table--stack')
    expect(wrapper.findAll('td').every((cell) => cell.attributes('data-label') === undefined)).toBe(true)
    wrapper.unmount()
  })
})
