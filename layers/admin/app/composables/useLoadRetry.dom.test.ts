import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useLoadRetry } from './useLoadRetry'

const broken = ref(true)
const box = ref(true)
let load: () => Promise<unknown> = () => Promise.resolve()
let retry: ReturnType<typeof useLoadRetry>

const Panel = defineComponent({
  setup() {
    const title = ref<HTMLElement | null>(null)
    retry = useLoadRetry(() => load(), () => broken.value, ref({ focusTitle: () => title.value?.focus() }))
    return () => h('div', [
      h('h2', { ref: title, tabindex: -1 }, 'Title'),
      box.value ? h('button', { type: 'button', onClick: () => { void retry.reload() } }, 'Retry') : null,
      h('input'),
    ])
  },
})

async function mounted() {
  broken.value = true
  box.value = true
  const wrapper = await mountSuspended(Panel, { attachTo: document.body })
  const button = wrapper.get('button').element
  button.focus()
  return { wrapper, button, title: wrapper.get('h2').element, input: wrapper.get('input').element }
}

const unmount: (() => void)[] = []
afterEach(() => { unmount.splice(0).forEach((done) => done()) })

describe('useLoadRetry', () => {
  it('moves the focus to the title once the retry button has left with its box', async () => {
    const { wrapper, title } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => { broken.value = false; box.value = false; return Promise.resolve() }

    await retry.reload()

    expect(document.activeElement).toBe(title)
  })

  it('leaves the focus where the reader took it while the load ran', async () => {
    const { wrapper, input } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => { input.focus(); broken.value = false; box.value = false; return Promise.resolve() }

    await retry.reload()

    expect(document.activeElement).toBe(input)
  })

  it('moves the focus to the title when the box left although the load did not succeed', async () => {
    const { wrapper, title } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => { box.value = false; return Promise.resolve() }

    await retry.reload()

    expect(document.activeElement).toBe(title)
    expect(retry.recovered.value).toBe('')
  })

  it('keeps the focus on the retry button when the load failed again', async () => {
    const { wrapper, button } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => Promise.resolve()

    await retry.reload()

    expect(document.activeElement).toBe(button)
  })

  it('is not left reloading by a load that throws', async () => {
    const { wrapper } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => Promise.reject(new Error('gone'))

    await expect(retry.reload()).rejects.toThrow('gone')

    expect(retry.reloading.value).toBe(false)
  })
})
