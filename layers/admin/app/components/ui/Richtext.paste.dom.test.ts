import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { Editor } from '@tiptap/vue-3'
import type { Transaction } from '@tiptap/pm/state'
import { nextTick } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { RichtextFieldDefOptions } from '#kestrel-core/app/types/kestrel'
import { spokenText, type DisplayText } from '../../utils/display-text'
import { valueHtml } from '../../utils/richtext/after-last-block'
import { resolveRichtextConfig } from '../../utils/richtext-options'
import UiRichtext from './Richtext.vue'
import RichtextToolbar from './RichtextToolbar.vue'

async function mountEditor(content: string, options?: RichtextFieldDefOptions) {
  document.elementFromPoint ??= () => null
  const wrapper = await mountSuspended(UiRichtext, { props: { modelValue: content, locale: 'en', ...(options ? { config: resolveRichtextConfig(options) } : {}) }, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('.ProseMirror').exists()).toBe(true))
  const editor = boundaryCast<Editor>(wrapper.findComponent(RichtextToolbar).props('editor'), 'host')
  editor.view.setProps({ handleScrollToSelection: () => true })
  const note = () => boundaryCast<DisplayText | null>(wrapper.emitted('update:note')?.at(-1)?.[0] ?? null, 'host')
  return { wrapper, editor, note }
}

function paste(editor: Editor, data: Record<string, string>, files: File[] = []) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: { getData: (type: string) => data[type] ?? '', files } })
  editor.view.dom.dispatchEvent(event)
}
const pasteText = (editor: Editor, text: string) => paste(editor, { 'text/plain': text })
const pasteHtml = (editor: Editor, html: string) => paste(editor, { 'text/html': html, 'text/plain': 'x' })

function typeText(editor: Editor, text: string) {
  for (const [at, line] of text.split('\n').entries()) {
    if (at > 0) editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    if (line !== '') editor.view.dispatch(editor.state.tr.insertText(line))
  }
}

const TABLE = '<table><tr><td>a</td><td>b</td></tr></table>'
const TABLE_NOTE = en['richtext.paste.table_one'].replace('{separator}', '|')
const PICTURE = '<img src="https://example.test/a.png">'

describe('ui/Richtext pasted text', () => {
  const places: [string, string, number][] = [
    ['an empty field', '', 1],
    ['the end of a paragraph', '<p class="lead">ab</p>', 3],
    ['the middle of a paragraph', '<p class="lead">ab</p><p>c</p>', 2],
    ['the end of a heading', '<h2>ab</h2>', 3],
    ['the middle of a heading', '<h2>ab</h2>', 2],
    ['bold text', '<p><strong>ab</strong></p>', 3],
    ['a list', '<ul><li><p>ab</p></li><li><p>c</p></li></ul>', 5],
    ['bold text in a list', '<ul class="wide"><li class="top"><p><strong>ab</strong></p></li></ul>', 5],
    ['the middle of a list item with a list below', '<ul><li><p>ab</p><ul><li><p>c</p></li></ul></li><li><p>d</p></li></ul>', 4],
    ['the start of a list item', '<ol><li class="top"><p>ab</p></li><li><p>c</p></li></ol>', 3],
    ['the second paragraph of a list item', '<ul><li><p>a</p><p>b</p></li></ul>', 7],
    ['the last item of a list', '<ul><li><p>ab</p></li></ul>', 5],
    ['a list in a list', '<ul><li><p>ab</p><ul><li><p>c</p></li></ul></li></ul>', 10],
    ['a quote', '<blockquote><p>ab</p></blockquote>', 4],
    ['the middle of a quote', '<blockquote><p>ab</p></blockquote>', 3],
  ]
  const texts = ['  one  two ', 'one\ntwo', 'one\ntwo\nthree\n\nfour\nfive\n', 'one\n\n\ntwo\n  \nthree', '\n\none\n\n', '\n\n\n\none']

  it.each(places)('gives the same document as typed text in %s', async (_name, content, at) => {
    for (const text of texts) {
      const [typed, pasted] = [await mountEditor(content), await mountEditor(content)]
      for (const { editor } of [typed, pasted]) editor.commands.setTextSelection(at)
      typeText(typed.editor, text)
      pasteText(pasted.editor, text)
      expect(valueHtml(pasted.editor), JSON.stringify(text)).toBe(valueHtml(typed.editor))
      expect(pasted.editor.state.selection.from).toBe(typed.editor.state.selection.from)
    }
  })

  it('reads every kind of line break and keeps spaces, tabs and hard spaces', async () => {
    const { editor, note } = await mountEditor('')
    pasteText(editor, ' a  b\r\n\r\nc\td\r\u00a0e ')
    expect(editor.getHTML()).toBe('<p> a  b</p><p></p><p>c\td</p><p>&nbsp;e </p>')
    expect(note()).toBeNull()
  })

  it('goes in over a selection and comes out with one undo', async () => {
    const { editor } = await mountEditor('<p>one two</p><p>three</p>')
    editor.commands.setTextSelection({ from: 5, to: 12 })
    pasteText(editor, 'x\n\ny')
    expect(editor.getHTML()).toBe('<p>one x</p><p></p><p>yree</p>')
    editor.commands.undo()
    expect(editor.getHTML()).toBe('<p>one two</p><p>three</p>')

    for (const again of [() => pasteText(editor, 'x\n\ny'), () => pasteHtml(editor, TABLE)]) {
      editor.commands.setTextSelection(4)
      typeText(editor, '!')
      again()
      editor.commands.undo()
      expect(editor.getHTML()).toBe('<p>one! two</p><p>three</p>')
      editor.commands.undo()
      expect(editor.getHTML()).toBe('<p>one two</p><p>three</p>')
    }
  })

  it.each([
    ['a paragraph', '', 1, 3],
    ['a list', '<ul><li><p>ab</p></li></ul>', 5, 5000],
    ['the middle of a quote', '<blockquote><p>ab</p></blockquote>', 3, 3],
  ])('takes a long text in a few steps in %s', async (_name, content, at, blankEach) => {
    const { editor } = await mountEditor(content)
    editor.commands.setTextSelection(at)
    const steps: number[] = []
    editor.on('transaction', ({ transaction }: { transaction: Transaction }) => { if (transaction.docChanged) steps.push(transaction.steps.length) })
    const lines = Array.from({ length: 5000 }, (_, line) => ((line + 1) % blankEach ? `Line ${line}` : ''))
    pasteText(editor, lines.join('\n'))
    let blocks = 0
    editor.state.doc.descendants((node) => { if (node.isTextblock) blocks++ })
    expect(blocks).toBe(5000)
    expect(steps).toHaveLength(1)
    expect(steps[0]).toBeLessThan(10)
  })

  it('leaves code of a code editor to the code block', async () => {
    const { editor } = await mountEditor('')
    paste(editor, { 'text/plain': 'a\n\nb', 'vscode-editor-data': '{"mode":"typescript"}' })
    expect(editor.getHTML()).toContain('a\n\nb</code></pre>')
  })

  it('still stays inside a code block and still turns selected words into a link', async () => {
    const code = await mountEditor('<pre><code>a</code></pre>')
    code.editor.commands.setTextSelection(2)
    pasteText(code.editor, 'b\n\nc')
    expect(code.editor.getHTML()).toBe('<pre><code>ab\n\nc</code></pre>')

    const link = await mountEditor('<p>one two</p>')
    link.editor.commands.setTextSelection({ from: 1, to: 4 })
    pasteText(link.editor, 'https://example.test/a')
    expect(link.editor.getHTML()).toContain('href="https://example.test/a"')
    expect(link.editor.getText()).toBe('one two')
    link.editor.commands.setTextSelection(1)
    pasteHtml(link.editor, '<p>x</p>')
    expect(link.editor.getText()).toBe('xone two')
  })

  it('comes back as it was when it was copied here', async () => {
    const { editor } = await mountEditor('<h2>a</h2><p> b  c</p><p></p><p>d<br>e</p><ul><li><p>f</p></li><li><p>g</p></li></ul>')
    editor.commands.selectAll()
    const { text } = editor.view.serializeForClipboard(editor.state.selection.content())
    expect(text).toBe('a\n b  c\n\nd\ne\nf\ng')
  })
})

describe('ui/Richtext note about a paste', () => {
  it('says what a table became and forgets it with the next edit, undo or paste', async () => {
    const { editor, note } = await mountEditor('<p>x</p>')
    const pasteTable = async () => {
      editor.commands.focus('end')
      pasteHtml(editor, TABLE)
      await nextTick()
      expect(note()).toEqual({ message: TABLE_NOTE })
    }
    await pasteTable()
    editor.commands.undo()
    expect(editor.getHTML()).toBe('<p>x</p>')
    expect(note()).toBeNull()

    await pasteTable()
    editor.commands.setTextSelection(1)
    expect(note()).toEqual({ message: TABLE_NOTE })
    editor.view.dispatch(editor.state.tr.insertText('y'))
    expect(note()).toBeNull()

    await pasteTable()
    pasteHtml(editor, '<p>plain</p>')
    await nextTick()
    expect(note()).toBeNull()

    await pasteTable()
    pasteText(editor, 'plain')
    await nextTick()
    expect(note()).toBeNull()
  })

  it('keeps the first and the last row apart from the words around the cursor', async () => {
    const { editor } = await mountEditor('<p>one two</p>')
    const pasted: [string, string][] = [
      [TABLE, '<p>one</p><p>a | b</p><p> two</p>'],
      [`<p>x</p>${TABLE}`, '<p>onex</p><p>a | b</p><p> two</p>'],
      [`${TABLE}<p>x</p>`, '<p>one</p><p>a | b</p><p>x two</p>'],
      ['<table><tr><td>x</td></tr></table>', '<p>onex two</p>'],
    ]
    for (const [html, expected] of pasted) {
      editor.commands.setTextSelection(4)
      pasteHtml(editor, html)
      expect(editor.getHTML()).toBe(expected)
      editor.commands.undo()
    }
    const empty = await mountEditor('')
    pasteHtml(empty.editor, TABLE)
    empty.editor.view.dispatch(empty.editor.state.tr.insertText('!'))
    expect(empty.editor.getHTML()).toBe('<p>a | b!</p>')
  })

  it('forgets it when the content is replaced from outside', async () => {
    const { wrapper, editor, note } = await mountEditor('')
    pasteHtml(editor, TABLE)
    await nextTick()
    expect(note()).not.toBeNull()
    await wrapper.setProps({ modelValue: '<p>stored</p>' })
    expect(note()).toBeNull()
  })

  it('names everything of one paste together, the way out for a picture last', async () => {
    const { editor, note } = await mountEditor('', { headings: [], formats: [] })
    pasteHtml(editor, `<h1>a</h1>${PICTURE}${PICTURE}<iframe></iframe><hr><ul><li>b</li></ul>${TABLE}`)
    await nextTick()
    expect(note()).toEqual({
      message: '',
      lines: ['Not inserted: 2 images, 1 embedded item, Horizontal rule.', TABLE_NOTE, 'Inserted as plain text: Heading\u00a01, Bullet list.'],
      fix: en['richtext.paste.pictureFix'],
    })
    expect(editor.getHTML()).toBe('<p>a</p><p>b</p><p>a | b</p>')
  })

  it.each([
    ['a picture as HTML', { 'text/html': PICTURE }, [], 'Not inserted: 1 image.'],
    ['a screenshot', {}, [new File([], 'a.png', { type: 'image/png' })], 'Not inserted: 1 image.'],
    ['a document', {}, [new File([], 'a.pdf', { type: 'application/pdf' })], 'Not inserted: 1 file.'],
  ])('leaves the text and the selection alone when %s is all there is', async (_name, data, files, said) => {
    const { wrapper, editor, note } = await mountEditor('<p>one two</p>')
    editor.commands.setTextSelection({ from: 1, to: 4 })
    paste(editor, data, files)
    await nextTick()
    expect(spokenText(note() ?? '')).toContain(said)
    expect(editor.state.selection.to).toBe(4)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
