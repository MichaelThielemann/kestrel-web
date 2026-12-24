import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import BulkBar from './BulkBar.vue'

describe('BulkBar', () => {
  it('is a labelled toolbar with its count as plain text, the extra slot before the actions and a clear button last', async () => {
    const wrapper = await mountSuspended(BulkBar, {
      props: { label: '3 selected', clearLabel: 'Clear selection' },
      slots: {
        extra: () => h('span', { class: 'extra' }, 'Select all'),
        default: () => h('span', { class: 'action' }, 'Delete'),
      },
    })

    const bar = wrapper.get('[role="toolbar"]')
    expect(bar.attributes('aria-label')).toBe('3 selected')
    expect(bar.find('[role="status"], [aria-live]').exists()).toBe(false)
    expect(bar.get('.ui-bulkbar__count').text()).toBe('3 selected')

    const order = Array.from(bar.element.querySelectorAll('.extra, .action, button')).map((el) => el.className || el.tagName)
    expect(order[0]).toBe('extra')
    expect(order[1]).toBe('action')
    const clear = bar.findAll('button').at(-1)
    expect(clear?.attributes('aria-label')).toBe('Clear selection')

    await clear?.trigger('click')
    expect(wrapper.emitted('clear')).toEqual([[]])
    wrapper.unmount()
  })

  it('marks the toolbar busy while an action runs', async () => {
    const wrapper = await mountSuspended(BulkBar, { props: { label: '1 selected', clearLabel: 'Clear', busy: true } })

    expect(wrapper.get('[role="toolbar"]').attributes('aria-busy')).toBe('true')
    wrapper.unmount()
  })

  it('keeps the button of the running action in reach of the keyboard', async () => {
    const run = vi.fn()
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, busy: true, actions: [{ key: 'delete', label: 'Delete', loading: true, run }] } })

    const button = wrapper.get('[data-bulk-key="delete"]')
    expect(button.attributes('disabled')).toBeUndefined()
    expect(button.attributes('aria-disabled')).toBe('true')
    await button.trigger('click')
    expect(run).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('words the count itself and draws each action as a secondary or danger button that runs it', async () => {
    const ran: string[] = []
    const actions = [
      { key: 'restore', label: 'Restore', icon: 'rotate-ccw' as const, run: () => ran.push('restore') },
      { key: 'purge', label: 'Delete for good', icon: 'trash' as const, danger: true, run: () => ran.push('purge') },
    ]
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions } })

    expect(wrapper.get('.ui-bulkbar__count').text()).toBe(en['selection.countPlural'].replace('{n}', '2'))
    const [restore, purge, clear] = wrapper.findAll('button')
    expect(restore?.classes()).toContain('ui-button--secondary')
    expect(purge?.classes()).toContain('ui-button--danger')
    expect(restore?.find('svg').exists()).toBe(true)
    expect(clear?.attributes('aria-label')).toBe(en['list.clearSelection'])
    expect(wrapper.get('[role="toolbar"]').attributes('data-toast-clear')).toBeDefined()

    await restore?.trigger('click')
    await purge?.trigger('click')
    expect(ran).toEqual(['restore', 'purge'])
    wrapper.unmount()
  })

  it('folds the actions between the first and the destructive one from the end, keeping the order', async () => {
    const inRow = '.ui-bulkbar__actions button:not(.ui-bulkbar__away)'
    const needed = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) { return this.querySelectorAll(inRow).length * 100 })
    const room = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400)
    const actions = ['Submit', 'Approve', 'Reject', 'Withdraw', 'Delete'].map((label) => ({ key: label, label, danger: label === 'Delete', run: () => {} }))
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })
    await flushPromises()

    expect(wrapper.findAll(inRow).map((button) => button.attributes('aria-label') ?? button.text())).toEqual(['Submit', 'Approve', en['editor.moreActions'], 'Delete'])
    wrapper.unmount()
    needed.mockRestore()
    room.mockRestore()
  })

  it('disables its actions while one of them runs', async () => {
    const wrapper = await mountSuspended(BulkBar, { props: { count: 1, busy: true, actions: [{ key: 'delete', label: 'Delete', run: () => {} }] } })

    expect(wrapper.findAll('button')[0]?.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('passes focus on to the next harmless action when the focused one is gone after running, past a destructive one', async () => {
    const actions = [
      { key: 'all', label: 'Select all', run: () => {} },
      { key: 'delete', label: 'Delete', danger: true, run: () => {} },
      { key: 'move', label: 'Move', run: () => {} },
    ]
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })
    const [all] = wrapper.findAll('button')
    all?.element.focus()
    await all?.trigger('click')
    await wrapper.setProps({ count: 3, actions: actions.slice(1) })
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('[data-bulk-key="move"]').element)
    wrapper.unmount()
  })

  it('passes focus on to the clear button, never to a destructive action', async () => {
    const actions = [
      { key: 'all', label: 'Select all', run: () => {} },
      { key: 'delete', label: 'Delete', danger: true, run: () => {} },
    ]
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })
    const [all] = wrapper.findAll('button')
    all?.element.focus()
    await all?.trigger('click')
    await wrapper.setProps({ count: 3, actions: [actions[1]!] })
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('.ui-bulkbar__clear').element)
    wrapper.unmount()
  })

  it('passes no focus to a destructive action that is running', async () => {
    const actions = [
      { key: 'all', label: 'Select all', run: () => {} },
      { key: 'delete', label: 'Delete', danger: true, loading: true, run: () => {} },
    ]
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })
    const [all] = wrapper.findAll('button')
    all?.element.focus()
    await all?.trigger('click')
    await wrapper.setProps({ count: 3, busy: true, actions: [actions[1]!] })
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('.ui-bulkbar__clear').element)
    wrapper.unmount()
  })

  it('takes a held Enter once: its repeats neither press a button nor reach it', async () => {
    const reached: boolean[] = []
    const actions = [
      { key: 'restore', label: 'Restore', run: () => {} },
      { key: 'purge', label: 'Delete for good', danger: true, run: () => {} },
    ]
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })

    for (const button of wrapper.findAll('button')) {
      button.element.addEventListener('keydown', (event) => reached.push(event.repeat))
      const first = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      const repeated = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })
      button.element.dispatchEvent(first)
      button.element.dispatchEvent(repeated)

      expect(first.defaultPrevented).toBe(false)
      expect(repeated.defaultPrevented).toBe(true)
    }
    expect(reached).toEqual([false, false, false])
    wrapper.unmount()
  })

  it('shows the short label of an action in the tight form, keeping a name that holds it', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
    const actions = [{ key: 'all', label: 'Select all 57 on this page', short: { label: 'Select all', name: 'Select all (57 on this page)' }, run: () => {} }]
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions } })
    await flushPromises()

    const all = wrapper.get('[data-bulk-key="all"]')
    expect(wrapper.get('[role="toolbar"]').attributes('data-tight')).toBeDefined()
    expect(all.text()).toBe('Select all')
    expect(all.attributes('aria-label')).toBe('Select all (57 on this page)')
    vi.restoreAllMocks()
    wrapper.unmount()
  })
})
