import { describe, expect, it } from 'vitest'
import { breakIdParts, breakParts } from './break-parts'

describe('breakParts', () => {
  it('splits after every slash and hyphen, but leaves the first slash with what follows', () => {
    expect(breakParts('/data/db-snap.bin')).toEqual(['/data/', 'db-', 'snap.bin'])
  })
})

describe('breakIdParts', () => {
  it('keeps a hyphen inside its piece so it cannot end a line on its own', () => {
    expect(breakIdParts('20261221T102428Z-01a298218b')).toEqual(['20261221T102428Z-01a298218b'])
  })

  it('splits a path after its slashes', () => {
    expect(breakIdParts('/data/kestrel.db.restore')).toEqual(['/', 'data/', 'kestrel.db.restore'])
  })
})
