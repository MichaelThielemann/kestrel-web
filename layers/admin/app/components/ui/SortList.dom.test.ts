import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import SortList from './SortList.vue'

const items = [
  { key: 'a', label: 'Anna' },
  { key: 'b', label: 'Ben' },
  { key: 'c', label: 'Clara' },
]

async function mountList(props: Record<string, unknown> = {}) {
  return mountSuspended(SortList, {
    props: { items, label: 'Team', removable: true, ...props },
    attachTo: document.body,
  })
}

const live = (wrapper: Awaited<ReturnType<typeof mountList>>) => wrapper.get('[role="status"]').text()
const rowLabels = (wrapper: Awaited<ReturnType<typeof mountList>>) =>
  wrapper.findAll('.ui-sort-row__label').map((n) => n.text())

describe('KestrelUiSortList', () => {
  it('ends a drag when the entries change under it and moves none', async () => {
    const wrapper = await mountList()
    const grip = () => wrapper.find('li[data-key="a"] [data-sort="grip"]')
    await grip().trigger('pointerdown', { pointerId: 1, clientY: 0 })
    await grip().trigger('pointermove', { pointerId: 1, clientY: 100 })
    await wrapper.setProps({ items: [...items].reverse() })
    await grip().trigger('pointerup', { pointerId: 1, clientY: 100 })
    expect(wrapper.emitted('move')).toBeUndefined()
    wrapper.unmount()
  })

  it('ends a lift when the entries change under it, shows all of them and moves none', async () => {
    const wrapper = await mountList()
    const grip = () => wrapper.find('li[data-key="a"] [data-sort="grip"]')
    await grip().trigger('keydown', { key: ' ' })
    await grip().trigger('keydown', { key: 'ArrowDown' })
    await wrapper.setProps({ items: [...items, { key: 'd', label: 'Dora' }] })
    expect(rowLabels(wrapper)).toEqual(['Anna', 'Ben', 'Clara', 'Dora'])
    expect(grip().attributes('aria-pressed')).toBe('false')
    await vi.waitFor(() =>
      expect(live(wrapper)).toBe(interpolate(en['sortList.cancelled'], { label: 'Anna', pos: 1, total: 4 })),
    )
    await grip().trigger('keydown', { key: ' ' })
    await grip().trigger('keydown', { key: ' ' })
    expect(wrapper.emitted('move')).toBeUndefined()
    wrapper.unmount()
  })

  it('takes no room in its field while it is empty, and still announces the last removal', async () => {
    const wrapper = await mountList({ items: items.slice(0, 1) })
    expect(wrapper.classes()).not.toContain('ui-sort-list--empty')
    await wrapper.get('[data-sort="remove"]').trigger('click')
    await wrapper.setProps({ items: [] })
    expect(wrapper.classes()).toContain('ui-sort-list--empty')
    await vi.waitFor(() => expect(live(wrapper)).toBe(interpolate(en['sortList.removed'], { label: 'Anna' })))
    wrapper.unmount()
  })

  it('names the list and each control after its entry, and marks the arrows at the ends as unavailable', async () => {
    const wrapper = await mountList()
    expect(wrapper.get('ul').attributes('aria-label')).toBe('Team')
    expect(rowLabels(wrapper)).toEqual(['Anna', 'Ben', 'Clara'])
    const first = wrapper.findAll('li')[0]!
    expect(first.get('[data-sort="grip"]').attributes('aria-label')).toBe(
      interpolate(en['sortList.grip'], { label: 'Anna' }),
    )
    expect(first.get('[data-sort="up"]').attributes('aria-disabled')).toBe('true')
    expect(first.get('[data-sort="down"]').attributes('aria-disabled')).toBeUndefined()
    expect(wrapper.findAll('li')[2]!.get('[data-sort="down"]').attributes('aria-disabled')).toBe('true')
    wrapper.unmount()
  })

  it('moves an entry with the arrow buttons and announces its new position', async () => {
    const wrapper = await mountList()
    await wrapper.findAll('li')[0]!.get('[data-sort="down"]').trigger('click')
    expect(wrapper.emitted('move')).toEqual([[0, 1]])
    expect(live(wrapper)).toBe(interpolate(en['sortList.moved'], { label: 'Anna', pos: 2, total: 3 }))
    wrapper.unmount()
  })

  it('does nothing on an arrow that points past the end', async () => {
    const wrapper = await mountList()
    await wrapper.findAll('li')[0]!.get('[data-sort="up"]').trigger('click')
    expect(wrapper.emitted('move')).toBeUndefined()
    wrapper.unmount()
  })

  it('lifts an entry with Space, moves it with the arrow keys and drops it with Space, emitting one move', async () => {
    const wrapper = await mountList()
    const grip = () => wrapper.find('li[data-key="a"] [data-sort="grip"]')
    await grip().trigger('keydown', { key: ' ' })
    expect(grip().attributes('aria-pressed')).toBe('true')
    expect(live(wrapper)).toBe(interpolate(en['sortList.lifted'], { label: 'Anna', pos: 1, total: 3 }))
    await grip().trigger('keydown', { key: 'ArrowDown' })
    await grip().trigger('keydown', { key: 'ArrowDown' })
    expect(rowLabels(wrapper)).toEqual(['Ben', 'Clara', 'Anna'])
    expect(live(wrapper)).toBe(interpolate(en['sortList.moved'], { label: 'Anna', pos: 3, total: 3 }))
    expect(wrapper.emitted('move')).toBeUndefined()
    await grip().trigger('keydown', { key: ' ' })
    expect(wrapper.emitted('move')).toEqual([[0, 2]])
    expect(live(wrapper)).toBe(interpolate(en['sortList.dropped'], { label: 'Anna', pos: 3, total: 3 }))
    wrapper.unmount()
  })

  it('puts a lifted entry back on Escape without emitting a move', async () => {
    const wrapper = await mountList()
    const grip = () => wrapper.find('li[data-key="b"] [data-sort="grip"]')
    await grip().trigger('keydown', { key: ' ' })
    await grip().trigger('keydown', { key: 'ArrowUp' })
    expect(rowLabels(wrapper)).toEqual(['Ben', 'Anna', 'Clara'])
    await grip().trigger('keydown', { key: 'Escape' })
    expect(rowLabels(wrapper)).toEqual(['Anna', 'Ben', 'Clara'])
    expect(wrapper.emitted('move')).toBeUndefined()
    expect(live(wrapper)).toBe(interpolate(en['sortList.cancelled'], { label: 'Ben', pos: 2, total: 3 }))
    wrapper.unmount()
  })

  it('ignores the arrow keys on a grip that is not lifted', async () => {
    const wrapper = await mountList()
    await wrapper.find('li[data-key="a"] [data-sort="grip"]').trigger('keydown', { key: 'ArrowDown' })
    expect(rowLabels(wrapper)).toEqual(['Anna', 'Ben', 'Clara'])
    expect(wrapper.emitted('move')).toBeUndefined()
    wrapper.unmount()
  })

  it('reorders by pointer drag on the grip and marks the dragged row', async () => {
    const wrapper = await mountList()
    const rows = wrapper.findAll('li')
    rows.forEach((row, i) => {
      row.element.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: i * 40, width: 200, height: 34 })
    })
    const grip = rows[0]!.get('[data-sort="grip"]')
    await grip.trigger('pointerdown', { pointerId: 1, clientY: 10 })
    expect(rows[0]!.classes()).toContain('is-dragging')
    await grip.trigger('pointermove', { pointerId: 1, clientY: 100 })
    expect(wrapper.find('.is-drop-target').exists()).toBe(true)
    await grip.trigger('pointerup', { pointerId: 1, clientY: 100 })
    expect(wrapper.emitted('move')).toEqual([[0, 2]])
    wrapper.unmount()
  })

  it('emits the key of a removed entry and announces the removal', async () => {
    const wrapper = await mountList()
    await wrapper.find('li[data-key="b"] [data-sort="remove"]').trigger('click')
    expect(wrapper.emitted('remove')).toEqual([['b']])
    expect(live(wrapper)).toBe(interpolate(en['sortList.removed'], { label: 'Ben' }))
    wrapper.unmount()
  })

  it('moves focus to the grip of the next entry after a removal, never to a remove button', async () => {
    const Host = defineComponent({
      setup() {
        const list = ref([...items])
        return () =>
          h(SortList, {
            items: list.value,
            label: 'Team',
            removable: true,
            onRemove: (key: string) => {
              list.value = list.value.filter((item) => item.key !== key)
            },
          })
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await wrapper.get('li[data-key="a"] [data-sort="remove"]').trigger('click')
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('li[data-key="b"] [data-sort="grip"]').element)
    wrapper.unmount()
  })

  it('moves focus to the control after the list when its last entry is removed', async () => {
    const Host = defineComponent({
      setup() {
        const list = ref([items[0]!])
        return () =>
          h('div', [
            h(SortList, {
              items: list.value,
              label: 'Team',
              removable: true,
              onRemove: () => {
                list.value = []
              },
            }),
            h('button', { type: 'button', class: 'after' }, 'Add'),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await wrapper.get('[data-sort="remove"]').trigger('click')
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('.after').element)
    expect(wrapper.get('[role="status"]').text()).toBe(interpolate(en['sortList.removed'], { label: 'Anna' }))
    wrapper.unmount()
  })

  it('shows no arrows for a single entry and keeps the label whole', async () => {
    const wrapper = await mountList({ items: [items[0]!] })
    expect(wrapper.find('[data-sort="up"]').exists()).toBe(false)
    expect(wrapper.find('[data-sort="down"]').exists()).toBe(false)
    expect(wrapper.find('[data-sort="grip"]').exists()).toBe(false)
    expect(wrapper.find('.ui-sort-row__grip-room').exists()).toBe(true)
    expect(wrapper.get('.ui-sort-row__label').attributes('title')).toBeUndefined()
    expect(wrapper.get('.ui-sort-row__label').text()).toBe('Anna')
    wrapper.unmount()
  })

  it('shows no grip and no arrows when the order is fixed, and marks a warned entry', async () => {
    const wrapper = await mountList({ reorderable: false, removable: false, warnings: ['c'] })
    await nextTick()
    expect(wrapper.find('[data-sort="grip"]').exists()).toBe(false)
    expect(wrapper.find('[data-sort="up"]').exists()).toBe(false)
    expect(wrapper.find('[data-sort="remove"]').exists()).toBe(false)
    expect(wrapper.get('li[data-key="c"]').find('.ui-sort-row__warning').exists()).toBe(true)
    expect(wrapper.get('li[data-key="c"]').text()).toContain(en['sortList.warning'])
    wrapper.unmount()
  })

  it('names a warned entry by the label given for it and keeps the standard one for the others', async () => {
    const wrapper = await mountList({ warnings: ['b', 'c'], warningLabels: { b: 'Alt text missing' } })
    await nextTick()
    expect(wrapper.get('li[data-key="b"] .ui-sort-row__warning').text()).toBe('Alt text missing')
    expect(wrapper.find('li[data-key="b"] .ui-sort-row__note').exists()).toBe(false)
    expect(wrapper.get('li[data-key="c"] .ui-sort-row__warning').text()).toBe(en['sortList.warning'])
    wrapper.unmount()
  })
})
