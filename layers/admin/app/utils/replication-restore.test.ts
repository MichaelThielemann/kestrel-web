import { describe, expect, it } from 'vitest'
import { CODE_SLOTS, messageParts, restoreCommand, restoreInstant } from './replication-restore'

describe('replication restore texts', () => {
  it('writes an instant the way kestrel restore --at reads it', () => {
    expect(restoreInstant(Date.UTC(2026, 11, 20, 9, 0, 0))).toBe('2026-12-20T09:00:00Z')
    expect(restoreInstant(Date.UTC(2026, 11, 20, 9, 0, 0, 8))).toBe('2026-12-20T09:00:00.008Z')
    expect(restoreCommand(restoreInstant(0))).toBe('kestrel restore --at 1970-01-01T00:00:00Z')
  })

  it('splits a message at its slots and keeps the text between them', () => {
    const text = `Run ${CODE_SLOTS.first} now, then ${CODE_SLOTS.second}.`
    expect(messageParts(text, { [CODE_SLOTS.first]: 'a', [CODE_SLOTS.second]: 'b' })).toEqual([
      { text: 'Run ', code: undefined },
      { text: CODE_SLOTS.first, code: 'a' },
      { text: ' now, then ', code: undefined },
      { text: CODE_SLOTS.second, code: 'b' },
      { text: '.', code: undefined },
    ])
  })
})
