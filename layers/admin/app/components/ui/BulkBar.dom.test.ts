import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { h } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { BulkAction } from '#kestrel-admin/utils/bulk-actions'
import BulkBar from './BulkBar.vue'
import BulkBarAction from './BulkBarAction.vue'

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

    const order = Array.from(bar.element.querySelectorAll('.extra, .action, button')).map(
      (el) => el.className || el.tagName,
    )
    expect(order[0]).toBe('extra')
    expect(order[1]).toBe('action')
    const clear = bar.findAll('button').at(-1)
    expect(clear?.attributes('aria-label')).toBe('Clear selection')

    await clear?.trigger('click')
    expect(wrapper.emitted('clear')).toEqual([[]])
    wrapper.unmount()
  })

  it('describes itself by its note, and has none without one', async () => {
    const wrapper = await mountSuspended(BulkBar, {
      props: { count: 2 },
      slots: { note: () => 'At most 1,000 at once.' },
    })
    const bar = wrapper.get('[role="toolbar"]')
    expect(wrapper.get(`[id="${bar.attributes('aria-describedby')}"]`).text()).toBe('At most 1,000 at once.')
    wrapper.unmount()
    const plain = await mountSuspended(BulkBar, { props: { count: 2 } })
    expect(plain.get('[role="toolbar"]').attributes('aria-describedby')).toBeUndefined()
    plain.unmount()
  })

  it('opens the tooltips of a two-line bar below it, but above it where a note stands there', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
    onTestFinished(() => {
      vi.restoreAllMocks()
    })
    const actions = [
      { key: 'all', label: 'Select all', shortcut: { keys: 'Control+A', label: 'Ctrl A' }, run: () => {} },
    ]
    const sides = async (slots: Record<string, () => string>) => {
      const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, slots })
      onTestFinished(() => wrapper.unmount())
      await flushPromises()
      expect(wrapper.get('[role="toolbar"]').attributes('data-stacked')).toBeDefined()
      return wrapper.findAllComponents(BulkBarAction).map((action): unknown => action.props('side'))
    }
    expect(await sides({})).toEqual(['bottom'])
    expect(await sides({ note: () => 'At most 1,000 at once.' })).toEqual(['top'])
  })

  it('marks the toolbar busy while an action runs', async () => {
    const wrapper = await mountSuspended(BulkBar, { props: { label: '1 selected', clearLabel: 'Clear', busy: true } })

    expect(wrapper.get('[role="toolbar"]').attributes('aria-busy')).toBe('true')
    wrapper.unmount()
  })

  it('keeps the button of the running action in reach of the keyboard', async () => {
    const run = vi.fn()
    const wrapper = await mountSuspended(BulkBar, {
      props: { count: 2, busy: true, actions: [{ key: 'delete', label: 'Delete', loading: true, run }] },
    })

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
    const needed = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
      return this.querySelectorAll(inRow).length * 100
    })
    const room = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400)
    const actions = ['Submit', 'Approve', 'Reject', 'Withdraw', 'Delete'].map((label) => ({
      key: label,
      label,
      danger: label === 'Delete',
      run: () => {},
    }))
    const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })
    await flushPromises()

    expect(wrapper.findAll(inRow).map((button) => button.attributes('aria-label') ?? button.text())).toEqual([
      'Submit',
      'Approve',
      en['editor.moreActions'],
      'Delete',
    ])
    wrapper.unmount()
    needed.mockRestore()
    room.mockRestore()
  })

  it('disables its actions while one of them runs', async () => {
    const wrapper = await mountSuspended(BulkBar, {
      props: { count: 1, busy: true, actions: [{ key: 'delete', label: 'Delete', run: () => {} }] },
    })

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

  describe('with an action beside the count', () => {
    const all = (over: Partial<BulkAction> = {}): BulkAction => ({
      key: 'all',
      label: 'Select all 480',
      short: { label: 'All 480', name: 'Select all 480' },
      beside: true,
      run: () => {},
      ...over,
    })
    const rest: BulkAction[] = [
      { key: 'publish', label: 'Publish', run: () => {} },
      { key: 'purge', label: 'Delete', danger: true, run: () => {} },
    ]
    const labels = (part: Element) =>
      Array.from(part.querySelectorAll('button'), (button) => button.textContent?.trim())

    it('draws it there and not among the others, first in the order of the keyboard', async () => {
      const wrapper = await mountSuspended(BulkBar, { props: { count: 1, actions: [all(), ...rest] } })
      expect(labels(wrapper.get('.ui-bulkbar__head').element)).toEqual(['Select all 480'])
      expect(labels(wrapper.get('.ui-bulkbar__actions').element)).toEqual(['Publish', 'Delete'])
      wrapper.unmount()
    })

    it('keeps the room of the count until the pointer leaves the bar, so that no action comes under it', async () => {
      const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(270)
      onTestFinished(() => width.mockRestore())
      const wrapper = await mountSuspended(BulkBar, {
        props: { count: 1, actions: [all(), ...rest] },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      const room = () => wrapper.get<HTMLElement>('.ui-bulkbar__head').element.style.minInlineSize
      expect(room()).toBe('')
      await wrapper.get('[data-bulk-key="all"]').trigger('click', { detail: 1 })
      await wrapper.setProps({ count: 480, actions: rest })
      expect(room()).toBe('270px')
      await wrapper.get('[role="toolbar"]').trigger('pointerleave')
      expect(room()).toBe('')

      await wrapper.setProps({ count: 1, actions: [all(), ...rest] })
      await wrapper.get('[data-bulk-key="all"]').trigger('click', { detail: 0 })
      expect(room()).toBe('')
    })

    it('hands its focus to the next action when it goes', async () => {
      const wrapper = await mountSuspended(BulkBar, {
        props: { count: 1, actions: [all(), ...rest] },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      const button = wrapper.get<HTMLElement>('[data-bulk-key="all"]')
      button.element.focus()
      await button.trigger('click')
      await wrapper.setProps({ count: 480, actions: rest })
      await flushPromises()
      expect(document.activeElement).toBe(wrapper.get('[data-bulk-key="publish"]').element)
    })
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

  describe('without the room for its actions', () => {
    const inRow = '.ui-bulkbar__actions button:not(.ui-bulkbar__away)'

    async function squeezed(room: number, actions: BulkAction[]) {
      const needed = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
        return Array.from(this.querySelectorAll(inRow)).reduce(
          (sum, button) => sum + (button.textContent?.trim().length ?? 0) * 10 + 20,
          0,
        )
      })
      const given = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(room)
      const wrapper = await mountSuspended(BulkBar, { props: { count: 2, actions }, attachTo: document.body })
      onTestFinished(() => {
        wrapper.unmount()
        needed.mockRestore()
        given.mockRestore()
      })
      await flushPromises()
      return {
        wrapper,
        shown: () => wrapper.findAll(inRow).map((button) => button.text() || button.attributes('aria-label')),
      }
    }

    const restore = { key: 'restore', label: 'Restore', run: () => {} }
    const purge = (run = () => {}) => ({ key: 'purge', label: 'Delete for good', danger: true, run })

    it('keeps the first action in the row and puts the destructive one into the menu, where it still runs', async () => {
      const run = vi.fn()
      const { wrapper, shown } = await squeezed(200, [restore, purge(run)])
      expect(shown()).toEqual(['Restore', en['editor.moreActions']])
      expect(wrapper.get('[role="toolbar"]').attributes('data-tight')).toBeUndefined()

      await wrapper.get('.ui-bulkbar__more').trigger('click')
      await flushPromises()
      const item = document.querySelector<HTMLElement>('[role="menuitem"]')
      expect(item?.textContent?.trim()).toBe('Delete for good')
      expect(item?.classList.contains('ui-menu__item--danger')).toBe(true)
      item?.click()
      await flushPromises()
      expect(run).toHaveBeenCalledOnce()
    })

    it('leaves its only action in the row, destructive or not', async () => {
      const { shown } = await squeezed(60, [purge()])
      expect(shown()).toEqual(['Delete for good'])
    })

    it('shortens a label that has a short form before it puts the destructive action into the menu', async () => {
      const { shown } = await squeezed(260, [
        {
          key: 'all',
          label: 'Select all 57 on this page',
          short: { label: 'Select all', name: 'Select all (57 on this page)' },
          run: () => {},
        },
        { ...purge(), label: 'Delete' },
      ])
      expect(shown()).toEqual(['Select all', 'Delete'])
    })

    it('shortens a label that has a short form before it folds the action that carries it', async () => {
      const all = {
        key: 'all',
        label: 'Select all 57 on this page',
        short: { label: 'Select all', name: 'Select all (57 on this page)' },
        run: () => {},
      }
      const { shown } = await squeezed(340, [
        { key: 'details', label: 'Details', run: () => {} },
        all,
        { ...purge(), label: 'Delete' },
      ])
      expect(shown()).toEqual(['Details', 'Select all', 'Delete'])
    })

    it('shortens an action beside the count, but never folds it', async () => {
      const beside: BulkAction = {
        key: 'all',
        label: 'Select all 480',
        short: { label: 'All 480', name: 'Select all 480' },
        beside: true,
        run: () => {},
      }
      const { wrapper, shown } = await squeezed(200, [
        beside,
        { key: 'publish', label: 'Publish', run: () => {} },
        { key: 'unpublish', label: 'Unpublish', run: () => {} },
        { ...purge(), label: 'Delete' },
      ])
      expect(wrapper.get('.ui-bulkbar__head').text()).toContain('All 480')
      expect(shown()).toEqual(['Publish', en['editor.moreActions'], 'Delete'])
      await wrapper.get('.ui-bulkbar__more').trigger('click')
      await flushPromises()
      expect([...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent?.trim())).toEqual([
        'Unpublish',
      ])
    })

    it('takes an action out of the menu while it shows its progress, spelled out beside the spinner', async () => {
      const all = {
        key: 'all',
        label: 'Select all 480',
        short: { label: 'All 480', name: 'Select all 480' },
        icon: 'check' as const,
        run: () => {},
      }
      const others = (last: BulkAction): BulkAction[] => [
        { key: 'publish', label: 'Publish', run: () => {} },
        last,
        { ...purge(), label: 'Delete' },
      ]
      const { wrapper, shown } = await squeezed(200, others(all))
      expect(shown()).toEqual(['Publish', en['editor.moreActions'], 'Delete'])
      await wrapper.setProps({ actions: others({ ...all, loading: true, progress: '200 of 480' }) })
      await flushPromises()
      expect(shown()).toContain('200 of 480')
      const running = wrapper.get('[data-bulk-key="all"]')
      expect(running.find('.ui-button__spinner').exists()).toBe(true)
      expect(running.classes()).not.toContain('ui-bulkbar__over')
    })
  })

  it('shows the short label of an action in the narrow forms, keeping a name that holds it', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(80)
    const actions = [
      {
        key: 'all',
        label: 'Select all 57 on this page',
        short: { label: 'Select all', name: 'Select all (57 on this page)' },
        run: () => {},
      },
    ]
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
