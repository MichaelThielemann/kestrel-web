import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import ComboboxList from './ComboboxList.vue'

const options = Array.from({ length: 40 }, (_, n) => ({ value: `o${n}`, label: `Option ${n}` }))
const chosenAt = 900

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ui/ComboboxList on opening', () => {
  it('scrolls to the chosen option', async () => {
    const scrolled: number[] = []
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return this.getAttribute('aria-selected') === 'true' ? chosenAt : 0
    })
    vi.spyOn(HTMLElement.prototype, 'scrollTop', 'set').mockImplementation(function (this: HTMLElement, value: number) {
      if (this.getAttribute('role') === 'listbox') scrolled.push(value)
    })
    const wrapper = await mountSuspended(ComboboxList, {
      props: { options, chosen: ['o30'], multiple: false, loading: false, loadFailed: false, query: '', count: 1 },
      attachTo: document.body,
    })
    await nextTick()
    expect(scrolled.at(-1)).toBe(chosenAt)
    wrapper.unmount()
  })
})
