import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { leftField, type LeftField } from './field-leave'

let left: (LeftField | null)[] = []
const by = (id: string) => document.getElementById(id)!
const move = (from: string, to: string | null) =>
  by(from).dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to === null ? null : by(to) }))

beforeEach(() => {
  left = []
  document.body.innerHTML = `
    <form id="form">
      <button id="save"></button>
      <div data-history-panel="">
        <div data-field-key="rows"><div data-field-key="title"><input id="title"></div><div data-field-key="price"><input id="price"></div><button id="add"></button></div>
        <div data-field-key="code"><input id="code"></div>
      </div>
      <div data-history-panel="b1"><div data-field-key="code"><input id="in-block"></div></div>
    </form>
    <input id="picker">`
  const form = by('form')
  form.addEventListener('focusout', (event) => left.push(leftField(event, form)))
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
})
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('leftField', () => {
  it('names the field of the document or of the block the focus leaves', () => {
    move('code', 'in-block')
    move('in-block', 'save')
    move('code', null)
    expect(left).toEqual([{ name: 'code' }, { name: 'code', blockId: 'b1' }, { name: 'code' }])
  })

  it('names a list only once the focus leaves all of its rows', () => {
    move('title', 'price')
    move('price', 'add')
    move('add', 'code')
    expect(left).toEqual([null, null, { name: 'rows' }])
  })

  it('names none while the focus is in a window opened from the field, on another program or on no field', () => {
    move('code', 'picker')
    move('save', 'code')
    vi.mocked(document.hasFocus).mockReturnValue(false)
    move('code', null)
    expect(left).toEqual([null, null, null])
  })
})
