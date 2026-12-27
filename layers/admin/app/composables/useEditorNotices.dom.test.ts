import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import type { LimitPlace } from './useLimitPlaces'
import { useEditorNotices } from './useEditorNotices'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('useEditorNotices focusFirstInvalid', () => {
  it('focuses the header of a row that is refused as a whole, with no field marked', async () => {
    let focus: (() => Promise<void>) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, focusFirstInvalid } = useEditorNotices({
          places: ref([]),
          revealBlock: () => {},
          form: () => ({ blocksField: '', values: {} }),
        })
        focus = focusFirstInvalid
        return () =>
          h('form', { ref: formEl }, [
            h('div', { class: 'ui-repeater__row', 'data-row-invalid': 'true' }, [
              h('div', { class: 'ui-sort-row__head' }, [
                h('button', { type: 'button', class: 'ui-repeater__toggle' }, 'Row'),
              ]),
            ]),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await focus!()
    expect(document.activeElement).toBe(wrapper.get('.ui-repeater__toggle').element)
    wrapper.unmount()
  })

  it('focuses the sentence that names the fields the form does not show, and no button that takes something out, where they stop the save', async () => {
    let focus: (() => Promise<void>) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, focusFirstInvalid } = useEditorNotices({
          places: ref([]),
          revealBlock: () => {},
          form: () => ({ blocksField: '', values: {} }),
        })
        focus = focusFirstInvalid
        const lead = (id: string, stops?: string) =>
          h('p', { id, class: 'editor__unshown-lead', tabindex: '-1', 'data-stops-save': stops })
        return () =>
          h('form', { ref: formEl }, [
            h('div', { class: 'editor__unshown' }, [
              lead('rest'),
              lead('refused', 'true'),
              h('button', { type: 'button' }, 'Clear'),
            ]),
            h('input'),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await focus!()
    expect(document.activeElement?.id).toBe('refused')
    wrapper.unmount()
  })
})

describe('useEditorNotices focusFirstInvalid on a refused group', () => {
  it('focuses its first control, since the group takes no focus itself', async () => {
    let focus: (() => Promise<void>) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, focusFirstInvalid } = useEditorNotices({
          places: ref([]),
          revealBlock: () => {},
          form: () => ({ blocksField: '', values: {} }),
        })
        focus = focusFirstInvalid
        return () =>
          h('form', { ref: formEl }, [
            h('div', { role: 'group', 'aria-invalid': 'true' }, [
              h('input', { type: 'hidden' }),
              h('span', { id: 'day', tabindex: 0 }),
              h('span', { tabindex: 0 }),
            ]),
            h('button', { type: 'submit' }, 'Save'),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    wrapper.get<HTMLButtonElement>('button').element.focus()
    await focus!()
    expect(document.activeElement?.id).toBe('day')
    wrapper.unmount()
  })
})

describe('useEditorNotices showLimit', () => {
  it('leads to the field of the row a limit stands in', async () => {
    let show: ((place: LimitPlace) => void) | undefined
    const Host = defineComponent({
      setup() {
        const { formEl, showLimit } = useEditorNotices({
          places: ref([]),
          revealBlock: () => {},
          form: () => ({ blocksField: '', values: {} }),
        })
        show = showLimit
        const row = (id: string) =>
          h('div', [
            h('div', { class: 'ui-repeater__row' }, [h('div', { 'data-field-key': 'icon' }, [h('input', { id })])]),
          ])
        return () =>
          h('form', { ref: formEl }, [
            h('div', { 'data-field-key': 'panels' }, [
              h('div', { class: 'ui-repeater__rows' }, [row('first'), row('second')]),
            ]),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    show!({
      key: 'panels/type',
      way: ['panels', '1', 'icon'],
      place: '/panels',
      where: 'Panels',
      message: '',
      kind: 'type',
      blocking: false,
      field: 'panels',
      fieldLabel: 'Panels',
      pointer: '/panels/1/icon',
      hiddenBy: [],
    })
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('second'))
    wrapper.unmount()
  })

  it('shows the block a limit stands in and goes to its field', async () => {
    let show: ((place: LimitPlace) => void) | undefined
    const revealBlock = vi.fn<(id: string) => void>()
    const Host = defineComponent({
      setup() {
        const { formEl, showLimit } = useEditorNotices({
          places: ref([]),
          revealBlock,
          form: () => ({ blocksField: 'body', values: { body: [{ id: 'b1', type: 'gallery' }] } }),
        })
        show = showLimit
        return () =>
          h('form', { ref: formEl }, [
            h('div', { class: 'block-fields', 'data-history-panel': 'b1' }, [
              h('div', { 'data-field-key': 'images' }, [h('button', { id: 'add' })]),
            ]),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    show!({
      key: 'b1/images',
      way: ['images'],
      place: '/body/0/props/images',
      where: 'Images',
      message: '',
      kind: 'limit',
      blocking: false,
      field: 'body',
      fieldLabel: 'Blocks',
      blockId: 'b1',
      pointer: '/body/0/props/images',
      hiddenBy: [],
    })
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('add'))
    expect(revealBlock).toHaveBeenCalledWith('b1')
    wrapper.unmount()
  })
})

describe('a place of the notice that is not on screen', () => {
  const refused = {
    message: 'Not saved.',
    places: [
      { label: 'Circle', pointer: '/circle' },
      { label: 'Title', pointer: '/title' },
    ],
  }

  async function mountForm() {
    let notices: ReturnType<typeof useEditorNotices> | undefined
    const Host = defineComponent({
      setup() {
        notices = useEditorNotices({
          places: ref([]),
          revealBlock: () => {},
          form: () => ({ blocksField: '', values: {} }),
          notice: () => refused,
        })
        const cell = (name: string) =>
          h('div', { 'data-field-key': name }, [h('input', { id: name, 'aria-invalid': 'true' })])
        return () => h('form', { ref: notices!.formEl }, [cell('other'), cell('title')])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    return { notices: notices!, wrapper }
  }

  it('makes a refused save go on to the next one that is', async () => {
    const { notices, wrapper } = await mountForm()
    await notices.focusFirstInvalid()
    expect(document.activeElement?.id).toBe('title')
    wrapper.unmount()
  })

  it('marks the field it leads to where that one is not refused itself, until the focus leaves it', async () => {
    let notices: ReturnType<typeof useEditorNotices> | undefined
    const Host = defineComponent({
      setup() {
        notices = useEditorNotices({
          places: ref([]),
          revealBlock: () => {},
          form: () => ({ blocksField: '', values: {} }),
          notice: () => ({
            message: 'Not saved.',
            places: [{ label: 'Colour (hidden, depends on Choice)', pointer: '/choice', place: '/colour' }],
          }),
        })
        return () =>
          h('form', { ref: notices!.formEl }, [
            h('div', { 'data-field-key': 'choice' }, [h('button', { type: 'button', id: 'choice' }, 'Red')]),
            h('button', { type: 'button', id: 'next' }, 'Next'),
          ])
      },
    })
    const wrapper = await mountSuspended(Host, { attachTo: document.body })
    await notices!.focusFirstInvalid()
    expect(document.activeElement?.id).toBe('choice')
    expect(wrapper.get('[data-field-key="choice"]').attributes()).toHaveProperty('data-place-mark')
    wrapper.get<HTMLElement>('#next').element.focus()
    expect(wrapper.get('[data-field-key="choice"]').attributes()).not.toHaveProperty('data-place-mark')
    wrapper.unmount()
  })
})
