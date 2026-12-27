import { describe, expect, it } from 'vitest'
import { editableHtml } from './stored-html'

describe('editableHtml', () => {
  it.each([
    [
      'a table',
      '<p>a</p><table><tbody><tr><th>Day</th><th>Hall</th></tr><tr><td>Mon</td><td></td></tr></tbody></table>',
      '<p>a</p><p>Day | Hall</p><p>Mon</p>',
    ],
    [
      'a table with a caption',
      '<table><caption>Hours</caption><tbody><tr><td>Mon</td><td><p>9</p><p>14</p></td></tr></tbody></table>',
      '<div>Hours</div><p>Mon |  9  14 </p>',
    ],
    ['a picture', '<p>a <img src="/a.png" alt="A"> b</p>', '<p>a   b</p>'],
    [
      'a picture with its caption',
      '<figure><img src="/a.png"><figcaption>Quay</figcaption></figure>',
      '<figure> <figcaption>Quay</figcaption></figure>',
    ],
    ['terms', '<dl><dt>a</dt><dt>b</dt></dl>', '<dl><div>a</div><div>b</div></dl>'],
  ])('opens %s as text', (_name, html, shown) => {
    expect(editableHtml(html)).toBe(shown)
  })

  it('gives back a text the editor keeps exactly as it is stored', () => {
    const html = '<p class="lead">a&nbsp;<b>b</b><br/>c</p>'
    expect(editableHtml(html)).toBe(html)
  })
})
