import { describe, expect, it } from 'vitest'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { rowTitle } from './row-title'

const fields: Record<string, FieldDef> = {
  count: { type: 'number' },
  heading: { type: 'text' },
  body: { type: 'richtext' },
}

describe('rowTitle', () => {
  it('takes the first text-like field that holds text', () => {
    expect(rowTitle(fields, { count: 3, heading: '  Twelve   years ', body: '<p>more</p>' })).toBe('Twelve years')
  })

  it('reads rich text as words, whatever element it starts with', () => {
    expect(rowTitle(fields, { heading: '', body: '<pre><code>a &amp; b</code></pre>' })).toBe('a & b')
  })

  it('is empty when no text-like field holds text', () => {
    expect(rowTitle(fields, { count: 3, heading: '   ', body: '<p></p>' })).toBe('')
  })

  it('leaves out a field the row hides', () => {
    const conditional: Record<string, FieldDef> = {
      kind: { type: 'boolean' },
      secret: { type: 'text', condition: { field: 'kind', is: true } },
      name: { type: 'text' },
    }
    expect(rowTitle(conditional, { kind: false, secret: 'hidden words', name: 'Shown' })).toBe('Shown')
  })
})
