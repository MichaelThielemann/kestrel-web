import { editableHtml } from './richtext/stored-html'
import { withoutTags } from './without-tags'

export type WordOpKind = 'same' | 'added' | 'removed'

export interface WordOp {
  kind: WordOpKind
  text: string
}

const MAX_TABLE_CELLS = 4_000_000

/**
 * The index pairs `[i, j]` of the longest common subsequence of two lists, in order. Entries both lists
 * start or end with are paired first, so a long list that differs only in the middle stays cheap; when the
 * middles are too large to align, only those outer entries are paired.
 */
export function alignLists(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }
  const pairs: Array<[number, number]> = []
  for (let i = 0; i < start; i++) pairs.push([i, i])

  const rows = endA - start
  const cols = endB - start
  if (rows > 0 && cols > 0 && rows * cols <= MAX_TABLE_CELLS) {
    const width = cols + 1
    const table = new Uint32Array((rows + 1) * width)
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = cols - 1; j >= 0; j--) {
        table[i * width + j] =
          a[start + i] === b[start + j]
            ? table[(i + 1) * width + j + 1]! + 1
            : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!)
      }
    }
    let i = 0
    let j = 0
    while (i < rows && j < cols) {
      if (a[start + i] === b[start + j]) {
        pairs.push([start + i, start + j])
        i++
        j++
      } else if (table[(i + 1) * width + j]! >= table[i * width + j + 1]!) i++
      else j++
    }
  }

  for (let k = 0; endA + k < a.length; k++) pairs.push([endA + k, endB + k])
  return pairs
}

function tokens(text: string): string[] {
  return text.match(/\s+|\S+/g) ?? []
}

interface TokenOp {
  kind: WordOpKind
  text: string
}

/**
 * Compares two texts word by word. Whitespace counts as a token of its own, so the runs of both sides
 * concatenate back to the original texts. A removed run comes before the added run that replaces it, and
 * whitespace between two changed words belongs to the change.
 */
export function diffWords(before: string, after: string): WordOp[] {
  const a = tokens(before)
  const b = tokens(after)
  const raw: TokenOp[] = []
  let i = 0
  let j = 0
  const gap = (toA: number, toB: number): void => {
    for (; i < toA; i++) raw.push({ kind: 'removed', text: a[i]! })
    for (; j < toB; j++) raw.push({ kind: 'added', text: b[j]! })
  }
  for (const [pairA, pairB] of alignLists(a, b)) {
    gap(pairA, pairB)
    raw.push({ kind: 'same', text: a[pairA]! })
    i = pairA + 1
    j = pairB + 1
  }
  gap(a.length, b.length)

  const ops: WordOp[] = []
  let removed = ''
  let added = ''
  const emit = (kind: WordOpKind, text: string): void => {
    if (text === '') return
    const last = ops[ops.length - 1]
    if (last?.kind === kind) last.text += text
    else ops.push({ kind, text })
  }
  const flush = (): void => {
    emit('removed', removed)
    emit('added', added)
    removed = ''
    added = ''
  }
  raw.forEach((token, index) => {
    const bridge =
      token.kind === 'same' &&
      /^\s+$/.test(token.text) &&
      raw[index - 1]?.kind !== undefined &&
      raw[index - 1]?.kind !== 'same' &&
      raw[index + 1]?.kind !== undefined &&
      raw[index + 1]?.kind !== 'same'
    if (token.kind === 'removed' || bridge) removed += token.text
    if (token.kind === 'added' || bridge) added += token.text
    if (token.kind === 'same' && !bridge) {
      flush()
      emit('same', token.text)
    }
  })
  flush()
  return ops
}

/** A run of the folded word diff: marked text, shown text, or an unchanged stretch that is hidden until it is opened. */
export type FoldedRun = WordOp | { kind: 'folded'; text: string; words: number }

/**
 * Keeps `context` words of unchanged text on each side of a change and folds the stretch in between (and the
 * text before the first and after the last change) when it holds at least `minFolded` words. A diff without a change is returned as it is.
 */
export function foldWords(ops: readonly WordOp[], context = 8, minFolded = 12): FoldedRun[] {
  if (!ops.some((op) => op.kind !== 'same')) return [...ops]
  const result: FoldedRun[] = []
  ops.forEach((op, index) => {
    if (op.kind !== 'same') {
      result.push(op)
      return
    }
    const chunks = op.text.match(/^\s*\S+\s*|\S+\s*/g) ?? [op.text]
    const keepHead = index > 0 ? context : 0
    const keepTail = index < ops.length - 1 ? context : 0
    const hidden = chunks.length - keepHead - keepTail
    if (hidden < minFolded) {
      result.push(op)
      return
    }
    if (keepHead) result.push({ kind: 'same', text: chunks.slice(0, keepHead).join('') })
    result.push({ kind: 'folded', text: chunks.slice(keepHead, chunks.length - keepTail).join(''), words: hidden })
    if (keepTail) result.push({ kind: 'same', text: chunks.slice(chunks.length - keepTail).join('') })
  })
  return result
}

/** Splits the whitespace at both ends of a marked run off, so it can be shown outside the mark. */
export function splitEdges(text: string): { lead: string; core: string; trail: string } {
  const core = text.trim()
  const start = core === '' ? text.length : text.length - text.trimStart().length
  return { lead: text.slice(0, start), core, trail: text.slice(start + core.length) }
}

const NAMED_ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const BLOCK_NAMES =
  'address|article|aside|blockquote|caption|dd|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|ol|p|pre|section|table|tr|ul'
const BLOCK_EDGE = new RegExp(`</(?:${BLOCK_NAMES})>|<(?=(?:${BLOCK_NAMES})\\b)`, 'gi')

/** The text of richtext markup: tags dropped, entities decoded, a line break where a paragraph, list item or line ends, and tables as the rows of text the editor opens them as. */
export function richtextPlainText(html: string): string {
  return withoutTags(
    editableHtml(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(BLOCK_EDGE, (edge) => (edge === '<' ? '\n<' : '\n')),
  )
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (match, name: string) => {
      if (name.startsWith('#')) {
        const code =
          name[1] === 'x' || name[1] === 'X' ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10)
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
      }
      return NAMED_ENTITIES[name.toLowerCase()] ?? match
    })
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
}
