import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import PresenceMark from './PresenceMark.vue'
import Icon from './ui/Icon.vue'

const props = { names: ['Ada Lovelace', 'Grace', 'Alan'], label: 'Kontakt' }

async function inRow() {
  const names = ref(['Ada'])
  const Row = defineComponent({
    setup: () => () =>
      h('table', [
        h('tbody', [
          h('tr', [
            h('td', [h('a', { href: '#edit' }, 'Kontakt'), h(PresenceMark, { names: names.value, label: 'Kontakt' })]),
          ]),
        ]),
      ]),
  })
  const wrapper = await mountSuspended(Row, { attachTo: document.body })
  return { wrapper, names }
}

describe('PresenceMark', () => {
  it('holds nothing while nobody else is there', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props: { names: [], label: 'Kontakt' } })
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('svg').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
    wrapper.unmount()
  })

  it('names the entry and everyone in the label of a button that takes the focus', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props })
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Kontakt: being edited by Ada Lovelace, Grace, and Alan')
    expect(button.attributes('aria-describedby')).toBeUndefined()
    expect(button.attributes('type')).toBe('button')
    wrapper.unmount()
  })

  it('shows one person for one name and two from two on', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props: { ...props, names: ['Ada'] } })
    expect(wrapper.getComponent(Icon).props('name')).toBe('user')
    await wrapper.setProps({ names: ['Ada', 'Grace'] })
    expect(wrapper.getComponent(Icon).props('name')).toBe('users')
    wrapper.unmount()
  })

  it('takes the tab order of the row it stands in', async () => {
    const wrapper = await mountSuspended(PresenceMark, { props: { ...props, tabindex: -1 } })
    expect(wrapper.get('button').attributes('tabindex')).toBe('-1')
    wrapper.unmount()
  })

  it('passes the focus to the link of its row when it goes', async () => {
    const { wrapper, names } = await inRow()
    wrapper.get('button').element.focus()
    names.value = []
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('a').element)
    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('leaves the focus alone when it goes without having it', async () => {
    const { wrapper, names } = await inRow()
    names.value = []
    await flushPromises()
    expect(document.activeElement).toBe(document.body)
    wrapper.unmount()
    document.body.innerHTML = ''
  })
})
