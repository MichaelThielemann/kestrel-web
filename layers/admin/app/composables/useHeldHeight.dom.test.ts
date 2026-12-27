import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref, useTemplateRef } from 'vue'
import { useHeldHeight } from './useHeldHeight'

const text = ref('Two places are empty.')

const Host = defineComponent({
  setup() {
    const box = useTemplateRef<HTMLElement>('box')
    const held = useHeldHeight(box, () => text.value)
    return () =>
      h('form', [
        h('div', { ref: 'box', class: 'box', style: { minBlockSize: held.value } }, text.value),
        h('input', { class: 'a' }),
        h('button', { class: 'b', type: 'button' }),
      ])
  },
})

const unmount: (() => void)[] = []
afterEach(() => unmount.splice(0).forEach((done) => done()))

async function mounted() {
  text.value = 'Two places are empty.'
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  unmount.push(() => wrapper.unmount())
  const box = wrapper.get<HTMLElement>('.box').element
  Object.defineProperty(box, 'offsetHeight', { configurable: true, value: 120 })
  return { wrapper, box, input: wrapper.get<HTMLInputElement>('input').element }
}

describe('the height a notice keeps while a field is typed in', () => {
  it('is kept when the notice gets shorter and freed when the field is left', async () => {
    const { wrapper, box, input } = await mounted()
    input.focus()
    text.value = ''
    await wrapper.vm.$nextTick()
    expect(box.style.minBlockSize).toBe('120px')

    input.blur()
    await wrapper.vm.$nextTick()
    expect(box.style.minBlockSize).toBe('')
  })

  it('waits for the pointer to come up, so what is being clicked does not move', async () => {
    const { wrapper, box, input } = await mounted()
    input.focus()
    text.value = ''
    await wrapper.vm.$nextTick()

    window.dispatchEvent(new Event('pointerdown'))
    input.blur()
    await wrapper.vm.$nextTick()
    expect(box.style.minBlockSize).toBe('120px')

    window.dispatchEvent(new Event('pointerup'))
    await new Promise((resolve) => setTimeout(resolve))
    expect(box.style.minBlockSize).toBe('')
  })

  it('is not kept while no field has the focus', async () => {
    const { wrapper, box } = await mounted()
    text.value = ''
    await wrapper.vm.$nextTick()
    expect(box.style.minBlockSize).toBe('')
  })
})
