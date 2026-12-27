import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useHistoryShortcuts } from './useHistoryShortcuts'

const mounted: { unmount: () => void }[] = []
afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  document.body.innerHTML = ''
})

async function setup() {
  const undo = vi.fn()
  const redo = vi.fn()
  const changed = { panel: 'open' }
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        useHistoryShortcuts({ enabled: () => true, undo, redo, reaches: (panel) => panel === changed.panel })
        return () =>
          h('div', [
            h('div', { 'data-history-panel': 'open' }, [
              h('input', { id: 'untouched' }),
              h('input', { id: 'typed' }),
              h('button', { id: 'button' }),
            ]),
            h('input', { id: 'search' }),
          ])
      },
    }),
    { attachTo: document.body },
  )
  mounted.push(wrapper)
  const press = (id: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true, ...init })
    wrapper.get(`#${id}`).element.dispatchEvent(event)
    return event
  }
  return { wrapper, undo, redo, changed, press }
}

describe('Ctrl+Z in a text field nobody typed in', () => {
  it('takes back a step that changed the open panel', async () => {
    const { undo, redo, press } = await setup()
    press('untouched')
    expect(undo).toHaveBeenCalledTimes(1)
    press('untouched', { shiftKey: true })
    expect(redo).toHaveBeenCalledTimes(1)
  })

  it('does nothing when the step changed another section', async () => {
    const { undo, redo, changed, press } = await setup()
    changed.panel = ''
    expect(press('untouched').defaultPrevented).toBe(true)
    press('untouched', { shiftKey: true })
    expect(undo).not.toHaveBeenCalled()
    expect(redo).not.toHaveBeenCalled()
  })

  it('leaves an input outside the form, such as a search, to the browser', async () => {
    const { undo, press } = await setup()
    expect(press('search').defaultPrevented).toBe(false)
    expect(undo).not.toHaveBeenCalled()
  })
})

describe('Ctrl+Z elsewhere', () => {
  it('stays with a field that holds typed input', async () => {
    const { wrapper, undo, press } = await setup()
    await wrapper.get('#typed').setValue('x')
    expect(press('typed').defaultPrevented).toBe(false)
    expect(undo).not.toHaveBeenCalled()
  })

  it('undoes whatever the last step changed while a button has the focus', async () => {
    const { undo, changed, press } = await setup()
    changed.panel = ''
    press('button')
    expect(undo).toHaveBeenCalledTimes(1)
  })
})
