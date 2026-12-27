import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import { useMediaSelection } from './useMediaSelection'
import { useMediaKeyboard } from './useMediaKeyboard'

function host(initial: string[]) {
  const keys = ref<string[]>(initial)
  const root = ref<HTMLElement | null>(null)
  const Host = defineComponent({
    setup() {
      const selection = useMediaSelection({ mode: 'library', items: ref([]) })
      const keyboard = useMediaKeyboard({
        root,
        keys,
        itemFor: () => undefined,
        selection,
        columns: () => keys.value.length,
        onDelete: () => {},
      })
      return () =>
        h(
          'ul',
          { ref: root, onFocusin: keyboard.onFocusin, onKeydown: keyboard.onKeydown },
          keys.value.map((key) => h('li', { key }, h('button', { 'data-roving-key': key, id: key }, key))),
        )
    },
  })
  return { keys, wrapper: mount(Host, { attachTo: document.body }) }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('keys inside a select or combobox', () => {
  it('are left to the field and to its list', () => {
    const { wrapper } = host(['a', 'b'])
    const item = document.getElementById('a')
    if (!item) throw new Error('no item')
    const field = document.createElement('span')
    field.setAttribute('role', 'combobox')
    const option = document.createElement('span')
    option.setAttribute('role', 'option')
    const listbox = document.createElement('span')
    listbox.setAttribute('role', 'listbox')
    listbox.append(option)
    item.append(field, listbox)
    for (const target of [item, field, option]) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(target === item)
    }
    wrapper.unmount()
  })
})

describe('focus after removed items', () => {
  it('moves to the first remaining item after several selected items are removed', async () => {
    const { keys, wrapper } = host(['a', 'b', 'c', 'd', 'e', 'f'])
    document.getElementById('c')?.focus()
    keys.value = ['a', 'e', 'f']
    await nextTick()
    await nextTick()

    expect(document.activeElement?.id).toBe('e')
    wrapper.unmount()
  })
})
