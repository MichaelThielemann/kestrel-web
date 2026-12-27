import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import type { LeftField } from '../utils/field-leave'
import { useFieldLeave } from './useFieldLeave'

let left: LeftField[] = []
let unmount = () => {}
const by = (id: string) => document.getElementById(id)!
const move = (from: string, to: string | null) =>
  by(from).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to === null ? null : by(to) }))
const mouse = (type: string, button = 0) => by('tree').dispatchEvent(new MouseEvent(type, { bubbles: true, button }))
const later = () =>
  new Promise((resolve) => {
    setTimeout(resolve)
  })

beforeEach(async () => {
  left = []
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  const Host = defineComponent({
    setup() {
      const form = ref<HTMLElement | null>(null)
      const onFocusOut = useFieldLeave(form, (field) => left.push(field))
      return () =>
        h('form', { ref: form, onFocusout: onFocusOut }, [
          h('div', { 'data-field-key': 'rows' }, [
            h('button', { id: 'add', type: 'button' }),
            h('input', { id: 'title' }),
          ]),
          h('button', { id: 'tree', type: 'button' }),
        ])
    },
  })
  const wrapper = await mountSuspended(Host, { attachTo: document.body })
  unmount = () => wrapper.unmount()
})
afterEach(() => {
  unmount()
  vi.restoreAllMocks()
})

describe('useFieldLeave', () => {
  it('names a field left with the keyboard at once', () => {
    move('title', 'tree')
    expect(left).toEqual([{ name: 'rows' }])
  })

  it('names a field left by pressing the mouse button only after the click', async () => {
    let atClick: LeftField[] | undefined
    by('tree').addEventListener('click', () => {
      atClick = [...left]
    })
    mouse('mousedown')
    move('title', 'tree')
    await later()
    expect(left).toEqual([])

    mouse('mouseup')
    mouse('click')
    expect(atClick).toEqual([])
    await later()
    expect(left).toEqual([{ name: 'rows' }])
  })

  it('names it as well when the press becomes a drag or came from another button', async () => {
    mouse('mousedown')
    move('title', null)
    mouse('dragend')
    await later()
    mouse('mousedown', 2)
    move('title', 'tree')
    expect(left).toEqual([{ name: 'rows' }, { name: 'rows' }])
  })

  it('names no field when the button that had the focus disappears and the new row takes it', async () => {
    move('add', null)
    by('title').focus()
    await later()
    expect(left).toEqual([])
  })

  it('names the field when the focus goes nowhere', async () => {
    move('title', null)
    await later()
    expect(left).toEqual([{ name: 'rows' }])
  })

  it('names nothing once the form is gone', async () => {
    mouse('mousedown')
    move('title', 'tree')
    unmount()
    window.dispatchEvent(new MouseEvent('mouseup'))
    await later()
    expect(left).toEqual([])
  })
})
