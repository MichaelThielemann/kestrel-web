import { describe, expect, it } from 'vitest'
import { templateParts } from './template-parts'

describe('templateParts', () => {
  it('splits a sentence into text and the places of its placeholders', () => {
    expect(templateParts('Give up {event} in {pipeline}?')).toEqual([
      { text: 'Give up ' },
      { slot: 'event' },
      { text: ' in ' },
      { slot: 'pipeline' },
      { text: '?' },
    ])
  })

  it('keeps a sentence without placeholders whole and starts or ends on a placeholder without empty text', () => {
    expect(templateParts('Nothing to fill')).toEqual([{ text: 'Nothing to fill' }])
    expect(templateParts('{a}{b}')).toEqual([{ slot: 'a' }, { slot: 'b' }])
  })
})
