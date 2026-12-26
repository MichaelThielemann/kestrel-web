import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import type { LimitPlace } from './useEditFormValidation'
import { useEditorNotices } from './useEditorNotices'

afterEach(() => { document.body.innerHTML = '' })

describe('useEditorNotices focusFirstInvalid', () => {
  it('focuses the header of a row that is refused as a whole, with no field marked', async () => {
    let focus: (() => Promise<void>) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, focusFirstInvalid } = useEditorNotices({ places: ref([]), blocked: ref(false), revealBlock: () => {}, form: () => ({ blocksField: '', values: {} }) })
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

describe('useEditorNotices showLimit', () => {
  it('leads to the field of the row a limit stands in', async () => {
    let show: ((place: LimitPlace) => void) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, showLimit } = useEditorNotices({ places: ref([]), blocked: ref(false), revealBlock: () => {}, form: () => ({ blocksField: '', values: {} }) })
        show = showLimit
        const row = (id: string) => h('div', [h('div', { class: 'ui-repeater__row' }, [h('div', { 'data-field-key': 'icon' }, [h('input', { id })])])])
        return () => h('form', { ref: formEl }, [h('div', { 'data-field-key': 'panels' }, [h('div', { class: 'ui-repeater__rows' }, [row('first'), row('second')])])])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    show!({ key: 'panels/type', place: '/panels', where: 'Panels', message: '', kind: 'type', blocking: false, field: 'panels', fieldLabel: 'Panels', pointer: '/panels/1/icon', hiddenBy: [] })
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('second'))
    wrapper.unmount()
  })

  it('shows the block a limit stands in and goes to its field', async () => {
    let show: ((place: LimitPlace) => void) | undefined
    const revealBlock = vi.fn<(id: string) => void>()
    const Host = defineComponent({
      setup() {
        const { formEl, showLimit } = useEditorNotices({ places: ref([]), blocked: ref(false), revealBlock, form: () => ({ blocksField: 'body', values: { body: [{ id: 'b1', type: 'gallery' }] } }) })
        show = showLimit
        return () => h('form', { ref: formEl }, [h('div', { 'class': 'block-fields', 'data-history-panel': 'b1' }, [h('div', { 'data-field-key': 'images' }, [h('button', { id: 'add' })])])])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    show!({ key: 'b1/images', place: '/body/0/props/images', where: 'Images', message: '', kind: 'limit', blocking: false, field: 'body', fieldLabel: 'Blocks', blockId: 'b1', pointer: '/body/0/props/images', hiddenBy: [] })
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('add'))
    expect(revealBlock).toHaveBeenCalledWith('b1')
    wrapper.unmount()
  })
})
