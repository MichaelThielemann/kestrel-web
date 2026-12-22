import { describe, expect, it } from 'vitest'
import { mediaFailureReason } from './media-failure-reason'

const t = (key: string) => key

describe('mediaFailureReason', () => {
  it.each([
    ['missing', 'media.failureReason.missing'],
    ['unreadable', 'media.failureReason.unreadable'],
    ['copy-write', 'media.failureReason.copyWrite'],
    ['unknown', 'media.failureReason.generic'],
    ['something new', 'media.failureReason.generic'],
    [undefined, 'media.failureReason.generic'],
  ])('words the code %s as %s', (reason, key) => {
    expect(mediaFailureReason(t, reason)).toBe(key)
  })
})
