import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useHistoryShortcuts } from './useHistoryShortcuts'

afterEach(() => { document.body.innerHTML = '' })

async function setup() {
  const undo = vi.fn()
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      useHistoryShortcuts({ enabled: () => true, undo, redo: vi.fn() })
      return () => h('div', [h('input', { id: 'untouched' }), h('input', { id: 'typed' })])
    },
  }), { attachTo: document.body })
  const pressUndo = (id: string) => wrapper.get(`#${id}`).element.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }))
  return { wrapper, undo, pressUndo }
}

describe('Ctrl+Z in a text field', () => {
  it('goes to the page history while nothing has been typed in the field', async () => {
    const { wrapper, undo, pressUndo } = await setup()
    pressUndo('untouched')
    expect(undo).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('stays with a field that holds typed input', async () => {
    const { wrapper, undo, pressUndo } = await setup()
    await wrapper.get('#typed').setValue('x')
    pressUndo('typed')
    expect(undo).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
