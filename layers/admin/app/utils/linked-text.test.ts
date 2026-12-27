import { describe, expect, it } from 'vitest'
import type { Translate } from '../actions/types'
import { joinLinked, linkedText } from './linked-text'
import { placeParts } from './place-parts'

const texts: Record<string, string> = {
  slow: 'Some measured time. The pipeline {pipeline} ran longest ({time}).',
  plain: 'Nothing here.',
}
const t: Translate = (key, values) =>
  (texts[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(values?.[name]))

describe('linkedText', () => {
  it('links the name where it stands, not where its letters appear first', () => {
    const text = linkedText(t, 'slow', { time: '2 sec' }, { pipeline: { label: 'me', pointer: 'pipeline:me' } })
    expect(text.message).toBe('Some measured time. The pipeline me ran longest (2 sec).')
    expect(placeParts(text)).toEqual([
      { text: 'Some measured time. The pipeline ' },
      { text: 'me', pointer: 'pipeline:me' },
      { text: ' ran longest (2 sec).' },
    ])
  })

  it('keeps the positions when sentences are joined', () => {
    const joined = joinLinked([
      linkedText(t, 'plain', {}),
      linkedText(t, 'slow', { time: '1 sec' }, { pipeline: { label: 'login', pointer: 'p' } }),
    ])
    expect(joined.message.slice(joined.places[0]?.at)).toMatch(/^login ran longest/)
  })
})
