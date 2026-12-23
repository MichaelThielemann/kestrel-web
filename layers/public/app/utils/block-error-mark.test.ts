import { describe, expect, it } from 'vitest'
import { blockFailure, markedBlockName } from './block-error-mark'

const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:8443'), { code: 'ECONNREFUSED' })

describe('what a preview shows about a failed block', () => {
  it('is the cause alone in a production build, never the message', () => {
    expect(blockFailure(new Error('props.items is undefined'), false)).toEqual({ cause: 'block' })
    expect(blockFailure(refused, false)).toEqual({ cause: 'source' })
    expect(blockFailure('broken', false)).toEqual({ cause: 'block' })
  })

  it('holds the message as well in development', () => {
    expect(blockFailure(refused, true)).toEqual({ cause: 'source', message: 'connect ECONNREFUSED 10.0.0.7:8443' })
    expect(blockFailure('broken', true)).toEqual({ cause: 'block', message: 'broken' })
  })

  it('names the block by its label, and an unknown type in readable words', () => {
    const names = { lang: 'en', byType: { quote: 'Quotation' } }
    expect(markedBlockName(names, 'quote')).toBe('Quotation')
    expect(markedBlockName(names, 'newsTeaser')).toBe('News Teaser')
    expect(markedBlockName(undefined, 'quote')).toBeUndefined()
    const byId = { b1: 'Quotation – To be' }
    expect(markedBlockName({ ...names, byId }, 'quote', 'b1')).toBe('Quotation – To be')
    expect(markedBlockName({ ...names, byId }, 'quote', 'b2')).toBe('Quotation')
  })
})
