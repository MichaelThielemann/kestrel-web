import { describe, expect, it } from 'vitest'
import { mediaFailureReason } from './media-failure-reason'

const t = (key: string) => key

describe('mediaFailureReason', () => {
  it.each([
    ['the stored file is missing', 'media.failureReason.missing'],
    ['ENOENT: no such file', 'media.failureReason.missing'],
    ['could not be read to its end', 'media.failureReason.unreadable'],
    ['the volume is read-only', 'media.failureReason.storage'],
    ['EACCES: permission denied', 'media.failureReason.storage'],
    ['something else entirely', 'media.failureReason.generic'],
    ['', 'media.failureReason.generic'],
  ])('words %j as %s without showing the store text', (message, key) => {
    expect(mediaFailureReason(t, message)).toBe(key)
  })
})
