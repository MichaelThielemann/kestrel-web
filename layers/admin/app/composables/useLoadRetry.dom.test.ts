import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useLoadRetry } from './useLoadRetry'

const broken = ref(true)
const box = ref(true)
let load: () => Promise<unknown> = () => Promise.resolve()
let retry: ReturnType<typeof useLoadRetry>
let clicked: Promise<void> = Promise.resolve()

const Panel = defineComponent({
  setup() {
    const title = ref<HTMLElement | null>(null)
    retry = useLoadRetry(
      () => load(),
      () => broken.value,
      ref({ focusTitle: () => title.value?.focus() }),
    )
    return () =>
      h('div', [
        h('h2', { ref: title, tabindex: -1 }, 'Title'),
        box.value
          ? h(
              'button',
              {
                type: 'button',
                onClick: (event: MouseEvent) => {
                  clicked = retry.reload(event)
                },
              },
              'Retry',
            )
          : null,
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
afterEach(() => {
  unmount.splice(0).forEach((done) => done())
})

describe('useLoadRetry', () => {
  it('moves the focus to the title once the retry button has left with its box', async () => {
    const { wrapper, title } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => {
      broken.value = false
      box.value = false
      return Promise.resolve()
    }

    await retry.reload()

    expect(document.activeElement).toBe(title)
  })

  it('leaves the focus where the reader took it while the load ran', async () => {
    const { wrapper, input } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => {
      input.focus()
      broken.value = false
      box.value = false
      return Promise.resolve()
    }

    await retry.reload()

    expect(document.activeElement).toBe(input)
  })

  it('moves the focus to the title when the box left although the load did not succeed', async () => {
    const { wrapper, title } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => {
      box.value = false
      return Promise.resolve()
    }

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

  it.each([
    ['succeeds', false],
    ['fails again', true],
  ])(
    'moves no focus to the title from a button that never had it and is still there when the load %s',
    async (_name, stays) => {
      const { wrapper, button, title } = await mounted()
      unmount.push(() => wrapper.unmount())
      button.blur()
      load = () => {
        broken.value = stays
        return Promise.resolve()
      }

      button.click()
      await clicked

      expect(document.activeElement).not.toBe(title)
      expect(document.activeElement).toBe(document.body)
    },
  )

  it('moves the focus to the title when a button that never had it has left', async () => {
    const { wrapper, button, title } = await mounted()
    unmount.push(() => wrapper.unmount())
    button.blur()
    load = () => {
      broken.value = false
      box.value = false
      return Promise.resolve()
    }

    button.click()
    await clicked

    expect(document.activeElement).toBe(title)
  })

  it('is not left reloading by a load that throws', async () => {
    const { wrapper } = await mounted()
    unmount.push(() => wrapper.unmount())
    load = () => Promise.reject(new Error('gone'))

    await expect(retry.reload()).rejects.toThrow('gone')

    expect(retry.reloading.value).toBe(false)
  })

  it('says the success of a second retry in the same view again', async () => {
    const during: string[] = []
    const retries: ReturnType<typeof useLoadRetry>[] = []
    const Pair = defineComponent({
      setup() {
        const region = ref<HTMLElement | null>(null)
        const read = async (): Promise<void> => {
          await nextTick()
          during.push(region.value?.textContent ?? '')
        }
        retries.push(
          useLoadRetry(read, () => false, ref(null)),
          useLoadRetry(read, () => false, ref(null)),
        )
        return () => h('p', { ref: region }, retries[0]?.recovered.value || retries[1]?.recovered.value)
      },
    })
    const wrapper = await mountSuspended(Pair)
    unmount.push(() => wrapper.unmount())

    await retries[0]?.reload()
    await retries[1]?.reload()

    expect(during).toEqual(['', ''])
    expect(wrapper.text()).not.toBe('')
  })
})
