import { describe, expect, it } from 'vitest'
import { de } from './de'
import { en } from './en'

describe('the question about a status that changed meanwhile', () => {
  it.each([
    'editor.conflictStatusPublishedBody',
    'editor.conflictStatusUnpublishedBody',
    'editor.conflictStatusChangedBody',
  ] as const)("does not claim %s was done elsewhere, as it may be the reader's own step", (key) => {
    expect(de[key]).not.toContain('an anderer Stelle')
    expect(en[key]).not.toContain('elsewhere')
  })
})
