import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useMoreBelow } from './useMoreBelow'

const box = (top: number, height: number) => () => new DOMRect(0, top, 100, height)

async function mountScroller() {
  const error = ref('')
  const other = ref('')
  const Scroller = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null)
      const more = useMoreBelow(root)
      return () =>
        h('div', { ref: root, 'data-more': more.value || undefined, style: 'scroll-padding-bottom: 48px' }, [
          h('div', { class: 'ui-field', 'data-invalid': error.value ? 'true' : undefined }, [
            h('input'),
            error.value ? h('p', error.value) : null,
          ]),
          h('p', { id: 'other' }, other.value),
        ])
    },
  })
  const wrapper = await mountSuspended(Scroller, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  const root = wrapper.get<HTMLElement>('div').element
  const field = wrapper.get('.ui-field').element
  const input = wrapper.get('input').element
  Object.defineProperties(root, { scrollHeight: { value: 900 }, clientHeight: { value: 400 } })
  root.getBoundingClientRect = box(0, 400)
  field.getBoundingClientRect = box(300, 90)
  input.getBoundingClientRect = box(310, 30)
  const shown: Element[] = []
  field.scrollIntoView = () => {
    shown.push(field)
  }
  input.scrollIntoView = () => {
    shown.push(input)
  }
  root.dispatchEvent(new Event('scroll'))
  await nextTick()
  return { error, other, input, shown, field }
}

describe('a refusal below what a scrolling area shows', () => {
  it('is scrolled into view with the field that has the focus, as soon as it appears', async () => {
    const { error, input, shown, field } = await mountScroller()
    input.focus()
    expect(shown).toEqual([])
    error.value = 'Too long'
    await vi.waitFor(() => expect(shown).toEqual([field]))
  })

  it('is scrolled into view when the focus comes back to the field', async () => {
    const { error, input, shown, field } = await mountScroller()
    error.value = 'Too long'
    await nextTick()
    await nextTick()
    expect(shown).toEqual([])
    input.focus()
    expect(shown).toEqual([field])
  })

  it('stays where it is when something else changes', async () => {
    const { error, other, input, shown, field } = await mountScroller()
    input.focus()
    error.value = 'Too long'
    await vi.waitFor(() => expect(shown).toEqual([field]))
    other.value = 'more text'
    await nextTick()
    await nextTick()
    expect(shown).toEqual([field])
  })
})
