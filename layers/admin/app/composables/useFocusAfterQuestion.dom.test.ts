import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useFocusAfterQuestion } from './useFocusAfterQuestion'

async function setup(overDialog: boolean) {
  const asked = ref(false)
  const busy = ref(false)
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      useFocusAfterQuestion(() => asked.value, () => busy.value, { overDialog })
      return () => h('div', [
        h('button', { id: 'page' }, 'page'),
        h('div', { id: 'dialog', role: 'dialog', tabindex: -1 }, [h('button', { id: 'save' }, 'save')]),
        asked.value ? h('div', { role: 'dialog' }, [h('button', { id: 'answer' }, 'answer')]) : null,
      ])
    },
  }), { attachTo: document.body })
  return { asked, busy, wrapper }
}

const focus = (id: string) => document.getElementById(id)?.focus()

describe('useFocusAfterQuestion', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it.each([[true, 'save'], [false, 'page']])('with overDialog %s gives focus back to %s once the view is idle', async (overDialog, back) => {
    const { asked, busy, wrapper } = await setup(overDialog)
    focus('page')
    focus('save')
    focus('dialog')
    asked.value = true
    await nextTick()
    focus('answer')
    busy.value = true
    asked.value = false
    await nextTick()
    expect(document.activeElement).toBe(document.body)
    busy.value = false
    await vi.waitFor(() => expect(document.activeElement?.id).toBe(back))
    wrapper.unmount()
  })
})
