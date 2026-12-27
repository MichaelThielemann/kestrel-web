import { describe, expect, it } from 'vitest'
import { panelChanged } from './history-reach'

const block = (id: string, text: string, slots?: Record<string, unknown>) => ({
  id,
  type: 'text',
  props: { text },
  ...(slots ? { slots } : {}),
})
const state = (over: Record<string, unknown> = {}) => ({
  title: 'T',
  seo: { description: '' },
  body: [block('a', 'one'), block('b', 'two')],
  ...over,
})

describe('panelChanged', () => {
  it('finds a changed value in the block the panel shows and in no other panel', () => {
    const after = state({ body: [block('a', 'one!'), block('b', 'two')] })
    expect(panelChanged(state(), after, 'body', 'a')).toBe(true)
    expect(panelChanged(state(), after, 'body', 'b')).toBe(false)
    expect(panelChanged(state(), after, 'body', '')).toBe(false)
  })

  it('counts a change of a page field for the page panel only', () => {
    const after = state({ seo: { description: 'typed' } })
    expect(panelChanged(state(), after, 'body', '')).toBe(true)
    expect(panelChanged(state(), after, 'body', 'a')).toBe(false)
  })

  it('counts a block that exists on one side only, and a nested block by itself', () => {
    const inserted = state({ body: [block('a', 'one'), block('b', 'two'), block('c', '')] })
    expect(panelChanged(state(), inserted, 'body', 'c')).toBe(true)
    expect(panelChanged(inserted, state(), 'body', 'c')).toBe(true)
    expect(panelChanged(state(), inserted, 'body', 'a')).toBe(false)
    const nested = (text: string) => state({ body: [block('p', 'x', { main: [block('k', text)] })] })
    expect(panelChanged(nested('1'), nested('2'), 'body', 'k')).toBe(true)
    expect(panelChanged(nested('1'), nested('2'), 'body', 'p')).toBe(false)
  })

  it('does not count a block that only changed its place', () => {
    const moved = state({ body: [block('b', 'two'), block('a', 'one')] })
    expect(panelChanged(state(), moved, 'body', 'a')).toBe(false)
    expect(panelChanged(state(), moved, 'body', '')).toBe(false)
  })

  it('reads every value as a page field in a record without blocks', () => {
    expect(panelChanged({ rows: [] }, { rows: [{}] }, '', '')).toBe(true)
    expect(panelChanged({ rows: [] }, { rows: [] }, '', '')).toBe(false)
  })
})
