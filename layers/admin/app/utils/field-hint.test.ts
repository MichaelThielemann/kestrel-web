import { describe, expect, it } from 'vitest'
import { joinHints } from './field-hint'

describe('joinHints', () => {
  it('joins the texts in order with a space', () => {
    expect(joinHints('Short and lower case.', 'Leave empty for the home page.')).toBe(
      'Short and lower case. Leave empty for the home page.',
    )
  })

  it('ends a text that lacks a final stop before the next one follows', () => {
    expect(joinHints('Short and lower case', 'Leave empty for the home page.')).toBe(
      'Short and lower case. Leave empty for the home page.',
    )
    expect(joinHints('Is it unique?', 'Leave empty.')).toBe('Is it unique? Leave empty.')
  })

  it('leaves the last text as written', () => {
    expect(joinHints('Short and lower case')).toBe('Short and lower case')
  })

  it('skips an absent or empty text', () => {
    expect(joinHints(undefined, '', 'Only this')).toBe('Only this')
    expect(joinHints(undefined, null, '  ')).toBeUndefined()
  })
})
