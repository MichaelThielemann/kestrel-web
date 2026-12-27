import { describe, expect, it } from 'vitest'
import { measureToolbarRow } from './row-fit'

function sized(el: HTMLElement, name: 'clientWidth' | 'offsetWidth', value: number) {
  Object.defineProperty(el, name, { configurable: true, value })
}

describe('measureToolbarRow', () => {
  it('takes the room of everything that stands before the strip', () => {
    const row = document.createElement('div')
    row.innerHTML =
      '<span class="block"></span><span class="ui-separator"></span><div class="strip"><button data-item="a"></button><button data-item="b"></button></div>'
    const [block, line, strip] = [...row.querySelectorAll<HTMLElement>(':scope > *')]
    sized(row, 'clientWidth', 210)
    sized(block!, 'offsetWidth', 90)
    sized(line!, 'offsetWidth', 1)
    line!.style.marginLeft = '8px'
    line!.style.marginRight = '8px'
    for (const [at, item] of [...strip!.children].entries()) {
      item.getBoundingClientRect = () => new DOMRect(at * 50, 0, 50, 0)
    }
    expect(measureToolbarRow(row, strip!, block!, false).hidden).toEqual([])
    sized(row, 'clientWidth', 196)
    expect(measureToolbarRow(row, strip!, block!, false).hidden).toEqual(['b'])
  })
})
