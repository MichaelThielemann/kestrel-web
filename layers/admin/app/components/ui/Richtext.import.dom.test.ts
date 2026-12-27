import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import type { Editor } from '@tiptap/vue-3'
import { boundaryCast } from '#kestrel/cast'
import { diffValue } from '../../utils/revision-value-diff'
import { richtextPlainText } from '../../utils/revision-word-diff'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

const cases: [string, string, string][] = [
  ['a line break inside a paragraph', '<p>One\ntwo</p>', '<p>One two</p>'],
  ['an indented paragraph', '<p>\n  One\r\n  two\n</p>\n<p>x</p>\n', '<p>One two</p><p>x</p>'],
  [
    'indented nested lists',
    '<ul>\n  <li>\n    <p>One</p>\n    <ul>\n      <li>\n        <p>\n          Two\n        </p>\n      </li>\n    </ul>\n  </li>\n</ul>\n',
    '<ul><li><p>One</p><ul><li><p>Two</p></li></ul></li></ul>',
  ],
  [
    'bold text across lines',
    '<p>a <strong>b\n  c</strong>\n  <em>d </em>\n  e</p>',
    '<p>a <strong>b c</strong> <em>d </em>e</p>',
  ],
  ['lines around a hard break', '<p>a\n  <br>\n  b</p>', '<p>a<br>b</p>'],
  [
    'typed spaces and hard spaces beside source breaks',
    '<p>a  b&nbsp;\n&nbsp;c</p><p>  d  </p>',
    '<p>a  b&nbsp; &nbsp;c</p><p>  d  </p>',
  ],
  [
    'preformatted text',
    '<pre><code>\n  a\n\n  b  </code></pre>\n<p>x</p>',
    '<pre><code>\n  a\n\n  b  </code></pre><p>x</p>',
  ],
]

const unwrapped: [string, string, string][] = [
  [
    'an indented table, whose rows become paragraphs',
    '<table>\n  <caption>Open</caption>\n  <tbody>\n    <tr>\n      <td>Mon</td>\n      <td>9 to 5</td>\n    </tr>\n    <tr>\n      <th>Tue</th>\n      <td>closed</td>\n    </tr>\n  </tbody>\n</table>\n',
    '<p>Open</p><p>Mon | 9 to 5</p><p>Tue | closed</p>',
  ],
  ['terms of a list', '<dl>\n  <dt>a</dt>\n  <dt>b</dt>\n</dl>\n', '<p>a</p><p>b</p>'],
]

async function mountWith(modelValue: string) {
  document.elementFromPoint ??= () => null
  const wrapper = await mountSuspended(UiRichtext, { props: { modelValue, locale: 'de' }, attachTo: document.body })
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  return { wrapper, editor }
}

describe('ui/Richtext line breaks of the HTML source', () => {
  it.each([...cases, ...unwrapped])('are not content: %s', async (name, source, shown) => {
    const { wrapper, editor } = await mountWith(source)
    expect(editor.getHTML()).toBe(shown)
    await wrapper.setProps({ modelValue: '<p>other</p>' })
    await wrapper.setProps({ modelValue: source })
    expect(editor.getHTML()).toBe(shown)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.text()).not.toContain('richtext.loss')
    expect(wrapper.find('.ui-alert').exists()).toBe(unwrapped.some(([other]) => other === name))
    wrapper.unmount()
  })

  it('keep the words of list items without paragraphs apart', () => {
    const bare = '<ul>\n  <li>\n    One\n    <ul>\n      <li>\n        Two\n      </li>\n    </ul>\n  </li>\n</ul>\n'
    expect(richtextPlainText(bare)).toBe('One\nTwo')
  })

  it.each([
    '<li>One\n<p>Two</p></li>',
    '<div>One<div>Two</div></div>',
    '<p>One</p><table><tbody><tr><td>Two</td></tr></tbody></table>',
  ])('keep the words before a block apart from it, %s', (html) => {
    expect(richtextPlainText(html)).toBe('One\nTwo')
  })

  it('make no difference between two versions', () => {
    const body = { type: 'richtext' }
    for (const [, source, shown] of cases) expect(diffValue(boundaryCast(body, 'host'), source, shown)).toBeNull()
    const table = unwrapped[0]?.[1] ?? ''
    expect(richtextPlainText(table)).toBe('Open\nMon | 9 to 5\nTue | closed')
  })
})
