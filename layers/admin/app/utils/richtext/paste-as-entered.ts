import { Extension, type Editor } from '@tiptap/vue-3'
import { closeHistory } from '@tiptap/pm/history'
import { Fragment, Slice, type Mark, type Node, type ResolvedPos, type Schema } from '@tiptap/pm/model'
import { Plugin, TextSelection, type Transaction } from '@tiptap/pm/state'
import { lossOfFiles, lostAnything, readPastedHtml, type PastedHtml, type PasteLoss } from './pasted-html'

interface PasteOptions {
  onLoss: (loss: PasteLoss | null) => void
}

interface PasteStorage {
  loss: PasteLoss | null
  text: string | null
  html: PastedHtml | null
}

const linesOf = (text: string): string[] => text.split(/\r\n?|\n/)

function paragraphs(schema: Schema, lines: readonly string[], $at: ResolvedPos, marks: readonly Mark[]): Node[] {
  const { paragraph } = schema.nodes
  if (!paragraph) return []
  const attrs = $at.parent.type === paragraph ? $at.parent.attrs : null
  return lines.map((line) => paragraph.create(attrs, line === '' ? null : schema.text(line, marks)))
}

function write(tr: Transaction, line: string): void {
  if (line !== '') tr.insertText(line)
  else if (!tr.selection.empty) tr.deleteSelection()
}

function splitHeading(tr: Transaction, lines: readonly string[], marks: readonly Mark[]): void {
  const { $from } = tr.selection
  const { parent } = $from
  const { schema } = parent.type
  const words = (line: string) => (line === '' ? Fragment.empty : Fragment.from(schema.text(line, marks)))
  const last = lines.at(-1) ?? ''
  const above = Fragment.from(
    lines
      .slice(0, -1)
      .map((line) => (line === '' ? schema.nodes.paragraph?.create() : undefined) ?? parent.copy(words(line))),
  )
  const start = $from.before()
  tr.replaceWith(start, $from.after(), above.addToEnd(parent.copy(words(last).append(parent.content))))
  tr.setSelection(TextSelection.create(tr.doc, start + above.size + 1 + last.length))
}

function writeRun(schema: Schema, tr: Transaction, rest: string[]): void {
  const { $from } = tr.selection
  const { parent, depth } = $from
  const blank = depth === 1 || parent.content.size > 0 ? -1 : rest.indexOf('')
  const run = rest.splice(0, blank < 0 ? rest.length : blank + 1)
  if (run.length < 2) return write(tr, run[0] ?? '')
  const marks = tr.storedMarks ?? $from.marks()
  if (parent.type === schema.nodes.heading) splitHeading(tr, run, marks)
  else {
    const item = $from.node(-1)
    const inItem = item.type === schema.nodes.listItem
    const blocks = paragraphs(schema, run, $from, marks).map((block) =>
      inItem ? item.type.create(item.attrs, block) : block,
    )
    tr.replaceSelection(new Slice(Fragment.from(blocks), inItem ? 2 : 1, inItem ? 2 : 1))
  }
  if (run.at(-1) === '') tr.ensureMarks(marks)
}

/**
 * Writes `text` at the selection as if it were typed, Enter for every line break, in one transaction. Lines whose
 * Enter only starts the same block again go in as one piece, because a step per line would keep one copy of the
 * document per line. An Enter in an empty paragraph of a list or a quote may end it, so it is a step of its own.
 */
export function writeLines(editor: Pick<Editor, 'chain' | 'schema'>, text: string): void {
  const { schema } = editor
  const [first = '', ...rest] = linesOf(text)
  const step =
    (change: (tr: Transaction) => void) =>
    ({ tr }: { tr: Transaction }) => {
      change(tr)
      return true
    }
  let chain = editor.chain().command(
    step((tr) => {
      write(tr, first)
    }),
  )
  while (rest.length) {
    chain = chain
      .first(({ commands }) => [
        () => schema.nodes.listItem !== undefined && commands.splitListItem('listItem'),
        () => commands.createParagraphNear(),
        () => commands.liftEmptyBlock(),
        () => commands.splitBlock(),
      ])
      .command(
        step((tr) => {
          writeRun(schema, tr, rest)
        }),
      )
  }
  chain
    .command(
      step((tr) => {
        tr.setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView()
      }),
    )
    .run()
}

const holdsContent = ({ content }: Slice): boolean => content.textBetween(0, content.size, '', 'x') !== ''

function wordsBesideHtml(event: ClipboardEvent): string | null {
  const text = event.clipboardData?.getData('text/plain') ?? ''
  return /[^\r\n\t]/.test(text) ? text : null
}

/** Text copied from the editor has one line per block, so that it is the same text when it is pasted as text. */
export const CopyAsLines = Extension.create({
  name: 'copyAsLines',
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        clipboardTextSerializer: ({ content }) =>
          content.textBetween(0, content.size, '\n', (leaf) => (leaf.type.name === 'hardBreak' ? '\n' : '')),
      },
    }),
  ],
})

/**
 * Pasted text is written as if it were typed, without the typing shortcuts such as `# `; pasted HTML goes through
 * `readPastedHtml`. The paste handlers of the formats, such as the one of a link over selected words, come first.
 * `onLoss` hears of every edit: with what it lost if it is a paste or a drop, otherwise with `null`. A paste or drop
 * that brings nothing the field can take leaves the text and the selection alone, and undo takes a paste back without
 * what was typed right before it.
 */
export const PasteAsEntered = Extension.create<PasteOptions, PasteStorage>({
  name: 'pasteAsEntered',
  priority: 50,
  addOptions: () => ({ onLoss: () => {} }),
  addStorage: () => ({ loss: null, text: null, html: null }),
  onTransaction({ transaction }) {
    if (!transaction.docChanged || transaction.getMeta('addToHistory') === false) return
    const origin: unknown = transaction.getMeta('uiEvent')
    this.options.onLoss(origin === 'paste' || origin === 'drop' ? this.storage.loss : null)
  },
  addProseMirrorPlugins() {
    const { editor, options, storage } = this
    const countFiles = (data: DataTransfer | null, slice: Slice) => {
      if (slice.size === 0 && !storage.html && data?.files.length) storage.loss = lossOfFiles(data.files)
    }
    const reset = () => {
      storage.loss = null
      storage.text = null
      storage.html = null
      return false
    }
    return [
      new Plugin({
        props: {
          handleDOMEvents: { paste: reset, drop: reset },
          transformPastedHTML(html) {
            const read = readPastedHtml(html, editor.schema)
            reset()
            storage.html = read
            if (lostAnything(read.loss)) storage.loss = read.loss
            return read.html
          },
          transformPasted(slice) {
            const { html } = storage
            return html
              ? new Slice(slice.content, html.startsWithRow ? 0 : slice.openStart, html.endsWithRow ? 0 : slice.openEnd)
              : slice
          },
          clipboardTextParser(text, $context) {
            reset()
            storage.text = text
            return new Slice(Fragment.from(paragraphs(editor.schema, linesOf(text), $context, $context.marks())), 0, 0)
          },
          handlePaste(view, event, slice) {
            view.dispatch(closeHistory(view.state.tr))
            countFiles(event.clipboardData, slice)
            const text = storage.text ?? (storage.loss || holdsContent(slice) ? null : wordsBesideHtml(event))
            if (text !== null) writeLines(editor, text)
            else if (slice.size > 0) return false
            else if (storage.loss) options.onLoss(storage.loss)
            return text !== null || storage.html !== null || storage.loss !== null
          },
          handleDrop(_view, event, slice, moved) {
            if (moved) return false
            countFiles(event.dataTransfer, slice)
            if (slice.size > 0 || !storage.loss) return false
            options.onLoss(storage.loss)
            return true
          },
        },
      }),
    ]
  },
})
