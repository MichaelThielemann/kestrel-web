import { describe, expect, it } from 'vitest'
import { withoutTags } from './without-tags'

describe('withoutTags', () => {
  it.each([
    ['<p class="a">One</p><p>two</p>', 'Onetwo'],
    ['1 < 2', '1 < 2'],
    ['<b>1</b> < 2 <i', '1 < 2 <i'],
    ['no markup', 'no markup'],
    ['', ''],
  ])('leaves the text of %j', (html, text) => {
    expect(withoutTags(html)).toBe(text)
  })

  it('puts another text in the place of each tag', () => {
    expect(withoutTags('One<br>two', ' ')).toBe('One two')
  })
})
