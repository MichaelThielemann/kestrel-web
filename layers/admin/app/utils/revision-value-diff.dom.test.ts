import { describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { NO_LOSS } from './richtext/gone-content'
import { diffValue } from './revision-value-diff'

const richtext: SerializedField = { type: 'richtext', required: false, unique: false }
const TABLE =
  '<table><tbody><tr><th>Day</th><th>Hall 1</th><th>Hall 2</th></tr><tr><td>Mon</td><td>9</td><td></td></tr></tbody></table>'
const AS_TEXT = '<p>Day | Hall 1 | Hall 2</p><p>Mon | 9</p>'
const QUAY = '<p><img src="/quay.png" alt="Quay"></p>'

describe('diffValue of richtext with pictures and tables', () => {
  it('names the table that became text and finds no other difference', () => {
    expect(diffValue(richtext, TABLE, AS_TEXT)).toEqual({
      kind: 'words',
      ops: [{ kind: 'same', text: 'Day | Hall 1 | Hall 2\nMon | 9' }],
      formattingOnly: false,
      gone: { ...NO_LOSS, tables: 1 },
    })
  })

  it('names a picture on the side that holds it', () => {
    expect(diffValue(richtext, `${QUAY}<p>North</p>`, '<p>North</p>')).toMatchObject({
      gone: { pictures: [{ alt: 'Quay' }] },
      formattingOnly: false,
    })
    expect(diffValue(richtext, '<p>North</p>', `${QUAY}<p>North</p>`)).toMatchObject({
      come: { pictures: [{ alt: 'Quay' }] },
      formattingOnly: false,
    })
  })

  it('names the formats that words of both sides lost or got, also beside changed words', () => {
    expect(diffValue(richtext, '<p>Open <em>daily</em> from nine</p>', '<p>Open daily from ten</p>')).toMatchObject({
      gone: { ...NO_LOSS, formats: ['richtext.italic'] },
      formattingOnly: false,
    })
    const bold = diffValue(richtext, '<h2>Open</h2>', '<p><strong>Open</strong></p>')
    expect(bold).toMatchObject({
      gone: { formats: ['richtext.heading2'] },
      come: { formats: ['richtext.bold'] },
      formattingOnly: true,
    })
  })

  it('names no format that only words of one side have, and none for another address of a link', () => {
    const removed = diffValue(richtext, '<p>Open <em>daily</em></p>', '<p>Open</p>')
    expect(removed).not.toHaveProperty('gone')
    const link = diffValue(richtext, '<p><a href="/a">Open</a></p>', '<p><a href="/b">Open</a></p>')
    expect(link).toMatchObject({ formattingOnly: true })
    expect(link).not.toHaveProperty('gone')
  })

  it('compares the formats in the cells of a table with those of its rows as text', () => {
    const table = '<table><tbody><tr><td><strong>Mon</strong></td><td><em>9</em></td></tr></tbody></table>'
    expect(diffValue(richtext, table, '<p><strong>Mon</strong> | 9</p>')).toMatchObject({
      gone: { tables: 1, formats: ['richtext.italic'] },
    })
  })

  it('says nothing of a picture both sides hold', () => {
    const diff = diffValue(richtext, `${QUAY}<p>North</p>`, `${QUAY}<p>South</p>`)
    expect(diff).not.toHaveProperty('gone')
    expect(diff).not.toHaveProperty('come')
  })
})

describe('diffValue of a list whose numbering alone changed', () => {
  const PLAIN = '<ol><li><p>a</p></li></ol>'
  it.each([
    ['its start', '<ol start="3"><li><p>a</p></li></ol>'],
    ['its kind', '<ol type="a"><li><p>a</p></li></ol>'],
  ])('says so for %s, set or removed', (_name, numbered) => {
    for (const [before, after] of [
      [numbered, PLAIN],
      [PLAIN, numbered],
    ]) {
      expect(diffValue(richtext, before, after)).toMatchObject({
        kind: 'words',
        ops: [{ kind: 'same', text: 'a' }],
        formattingOnly: true,
        numberingOnly: true,
      })
    }
  })

  it('leaves it at the formatting where something else changed with it', () => {
    const diff = diffValue(richtext, PLAIN, '<ol start="3"><li><p><strong>a</strong></p></li></ol>')
    expect(diff).toMatchObject({ formattingOnly: true })
    expect(diff).not.toHaveProperty('numberingOnly')
  })
})
