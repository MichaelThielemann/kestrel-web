import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useEditorNotices } from './useEditorNotices'

afterEach(() => { document.body.innerHTML = '' })

describe('useEditorNotices focusFirstInvalid', () => {
  it('focuses the header of a row that is refused as a whole, with no field marked', async () => {
    let focus: (() => Promise<void>) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, focusFirstInvalid } = useEditorNotices({ places: ref([]), blocked: ref(false), revealBlock: () => {} })
        focus = focusFirstInvalid
        return () => h('form', { ref: formEl }, [
          h('div', { class: 'ui-repeater__row', 'data-row-invalid': 'true' }, [
            h('div', { class: 'ui-sort-row__head' }, [h('button', { type: 'button', class: 'ui-repeater__toggle' }, 'Row')]),
          ]),
        ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await focus!()
    expect(document.activeElement).toBe(wrapper.get('.ui-repeater__toggle').element)
    wrapper.unmount()
  })
})

describe('useEditorNotices notice height', () => {
  it('is published for the panes below while a refusal stands over the form, as for a limit', async () => {
    const resized: (() => void)[] = []
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: () => void) { resized.push(callback) }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    })
    onTestFinished(() => { vi.unstubAllGlobals() })
    const refused = ref(false)
    const Host = defineComponent({
      setup() {
        const { formEl, noticesEl } = useEditorNotices({ places: ref([]), blocked: ref(false), revealBlock: () => {} })
        return () => h('form', { ref: formEl }, [
          h('div', { ref: noticesEl, class: 'editor__notices' }, refused.value ? [h('div', { class: 'editor__error' }, 'Refused')] : []),
        ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    const height = () => document.querySelector('form')?.style.getPropertyValue('--editor-notices-h')
    Object.defineProperty(wrapper.get('.editor__notices').element, 'offsetHeight', { get: () => 96 })

    resized.forEach((callback) => callback())
    expect(height()).toBe('0px')

    refused.value = true
    await nextTick()
    resized.forEach((callback) => callback())
    expect(height()).toBe('96px')
  })
})

