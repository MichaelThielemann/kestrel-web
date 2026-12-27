import { describe, expect, it } from 'vitest'
import { alignLists, diffWords, foldWords, richtextPlainText, splitEdges, type WordOp } from './revision-word-diff'

const compact = (ops: WordOp[]): string =>
  ops.map((op) => `${op.kind === 'same' ? '=' : op.kind === 'added' ? '+' : '-'}${op.text}`).join('|')

describe('diffWords', () => {
  it('returns one unchanged run for equal text', () => {
    expect(diffWords('one two three', 'one two three')).toEqual([{ kind: 'same', text: 'one two three' }])
  })

  it('marks a replaced word as removed followed by added, keeping the words around it', () => {
    expect(compact(diffWords('the quick fox', 'the slow fox'))).toBe('=the |-quick|+slow|= fox')
  })

  it('marks words added at the end and removed in the middle', () => {
    expect(compact(diffWords('a b c', 'a b c d'))).toBe('=a b c|+ d')
    expect(compact(diffWords('a b c d', 'a d'))).toBe('=a |-b c |=d')
  })

  it('merges neighbouring runs of one kind into a single run', () => {
    const ops = diffWords('alpha beta gamma delta', 'alpha one two delta')
    expect(ops.filter((op) => op.kind === 'removed')).toHaveLength(1)
    expect(ops.filter((op) => op.kind === 'added')).toHaveLength(1)
  })

  it('handles an empty side', () => {
    expect(diffWords('', 'new words')).toEqual([{ kind: 'added', text: 'new words' }])
    expect(diffWords('old words', '')).toEqual([{ kind: 'removed', text: 'old words' }])
    expect(diffWords('', '')).toEqual([])
  })

  it('treats a changed line break as a change', () => {
    expect(compact(diffWords('a\nb', 'a b'))).toBe('=a|-\n|+ |=b')
  })

  it('reproduces both texts from its runs', () => {
    const before = 'Das ist der alte Text mit vielen Wörtern'
    const after = 'Das ist ein neuer Text mit Wörtern'
    const ops = diffWords(before, after)
    expect(
      ops
        .filter((op) => op.kind !== 'added')
        .map((op) => op.text)
        .join(''),
    ).toBe(before)
    expect(
      ops
        .filter((op) => op.kind !== 'removed')
        .map((op) => op.text)
        .join(''),
    ).toBe(after)
  })

  it('falls back to one removed and one added run for very long texts instead of stalling', () => {
    const before = Array.from({ length: 6000 }, (_, i) => `a${i}`).join(' ')
    const after = Array.from({ length: 6000 }, (_, i) => `b${i}`).join(' ')
    const started = Date.now()
    const ops = diffWords(before, after)
    expect(Date.now() - started).toBeLessThan(2000)
    expect(ops).toEqual([
      { kind: 'removed', text: before },
      { kind: 'added', text: after },
    ])
  })

  it('still finds the common start and end of very long texts', () => {
    const middle = (tag: string) => Array.from({ length: 6000 }, (_, i) => `${tag}${i}`).join(' ')
    const ops = diffWords(`start ${middle('a')} end`, `start ${middle('b')} end`)
    expect(ops[0]).toEqual({ kind: 'same', text: 'start ' })
    expect(ops[ops.length - 1]).toEqual({ kind: 'same', text: ' end' })
  })
})

describe('richtextPlainText', () => {
  it('drops tags, decodes entities and keeps paragraph breaks', () => {
    expect(richtextPlainText('<p>Fish &amp; <strong>chips</strong></p><p>Second&nbsp;line</p>')).toBe(
      'Fish & chips\nSecond line',
    )
  })

  it('breaks at list items and line breaks', () => {
    expect(richtextPlainText('<ul><li>one</li><li>two<br>three</li></ul>')).toBe('one\ntwo\nthree')
  })

  it('returns an empty string for empty markup', () => {
    expect(richtextPlainText('<p></p>')).toBe('')
  })
})

describe('alignLists', () => {
  it('pairs equal entries in order and leaves the rest unpaired', () => {
    expect(alignLists(['a', 'b', 'c'], ['a', 'x', 'c'])).toEqual([
      [0, 0],
      [2, 2],
    ])
  })

  it('keeps the longest run in the same order when entries swap', () => {
    expect(alignLists(['a', 'b', 'c'], ['b', 'c', 'a'])).toEqual([
      [1, 0],
      [2, 1],
    ])
  })

  it('returns no pairs when nothing matches', () => {
    expect(alignLists(['a'], ['b'])).toEqual([])
  })
})

const words = (count: number, prefix: string): string =>
  Array.from({ length: count }, (_, i) => `${prefix}${i}`).join(' ')

describe('foldWords', () => {
  it('keeps a few words around each change and folds the rest', () => {
    const before = `${words(40, 'a')} x ${words(40, 'b')}`
    const after = `${words(40, 'a')} y ${words(40, 'b')}`
    const runs = foldWords(diffWords(before, after), 3)
    expect(runs.map((run) => run.kind)).toEqual(['folded', 'same', 'removed', 'added', 'same', 'folded'])
    const folded = runs.filter((run) => run.kind === 'folded')
    expect(folded.map((run) => run.kind === 'folded' && run.words)).toEqual([37, 37])
    expect(
      runs
        .map((run) => run.text)
        .join('')
        .replace(/ {2,}/g, ' '),
    ).toContain('a39')
  })

  it('does not fold a short stretch or text without a change', () => {
    expect(foldWords(diffWords('a b c d e f', 'a b c d e g'), 2).some((run) => run.kind === 'folded')).toBe(false)
    const same = diffWords(words(50, 'w'), words(50, 'w'))
    expect(foldWords(same)).toEqual(same)
  })

  it('loses no text when the runs are joined', () => {
    const before = `${words(30, 'a')} x ${words(30, 'b')} z`
    const after = `${words(30, 'a')} y ${words(30, 'b')}`
    const ops = diffWords(before, after)
    const joined = (runs: readonly { kind: string; text: string }[]): string =>
      runs
        .filter((run) => run.kind !== 'added')
        .map((run) => run.text)
        .join('')
    expect(joined(foldWords(ops, 2))).toBe(before)
  })
})

describe('splitEdges', () => {
  it('moves the whitespace at both ends out of the marked text', () => {
    expect(splitEdges(' to the team ')).toEqual({ lead: ' ', core: 'to the team', trail: ' ' })
    expect(splitEdges('word')).toEqual({ lead: '', core: 'word', trail: '' })
    expect(splitEdges('\n ')).toEqual({ lead: '\n ', core: '', trail: '' })
  })
})
