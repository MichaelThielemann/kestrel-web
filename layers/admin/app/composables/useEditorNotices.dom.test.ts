import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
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
            h('div', { class: 'ui-repeater__head' }, [h('button', { type: 'button', class: 'ui-repeater__toggle' }, 'Row')]),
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
