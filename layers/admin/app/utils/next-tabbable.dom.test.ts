import { afterEach, describe, expect, it } from 'vitest'
import { nextTabbable } from './next-tabbable'

afterEach(() => {
  document.body.innerHTML = ''
})

function page(html: string) {
  document.body.innerHTML = html
  const get = (id: string) => {
    const el = document.getElementById(id)
    if (!el) throw new Error(`no #${id}`)
    return el
  }
  return get
}

describe('nextTabbable', () => {
  it('finds the following and the preceding control in document order', () => {
    const get = page('<button id="a"></button><input id="b"><a id="c" href="#">c</a>')
    expect(nextTabbable(get('a'))).toBe(get('b'))
    expect(nextTabbable(get('b'))).toBe(get('c'))
    expect(nextTabbable(get('c'), true)).toBe(get('b'))
  })

  it('returns null at both ends', () => {
    const get = page('<button id="a"></button><button id="b"></button>')
    expect(nextTabbable(get('b'))).toBeNull()
    expect(nextTabbable(get('a'), true)).toBeNull()
  })

  it('skips disabled, hidden, inert and tabindex -1 controls and hidden inputs', () => {
    const get = page(
      '<button id="a"></button><button disabled></button><button hidden></button><div inert><button></button></div><button tabindex="-1"></button><input type="hidden"><button style="display: none"></button><button id="z"></button>',
    )
    expect(nextTabbable(get('a'))).toBe(get('z'))
  })

  it('does not skip a control that only sits inside an aria-hidden region', () => {
    const get = page('<button id="a"></button><div aria-hidden="true"><button id="b"></button></div>')
    expect(nextTabbable(get('a'))).toBe(get('b'))
  })
})
