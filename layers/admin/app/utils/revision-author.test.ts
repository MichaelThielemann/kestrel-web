import { describe, expect, it } from 'vitest'
import { revisionAuthorName } from './revision-author'

const t = (key: string): string => key

describe('revisionAuthorName', () => {
  it('uses the recorded name', () => {
    expect(revisionAuthorName(t, { id: 'u1', name: 'admin' })).toBe('admin')
  })

  it('calls an author without id or name a deleted user', () => {
    expect(revisionAuthorName(t, { id: null, name: null })).toBe('revisions.deletedAuthor')
  })

  it('calls the actor of a scheduled run the schedule, not a deleted user', () => {
    expect(revisionAuthorName(t, { id: null, name: 'schedule' })).toBe('revisions.scheduleAuthor')
  })

  it('does not take an account named like the schedule for it', () => {
    expect(revisionAuthorName(t, { id: 'u1', name: 'schedule' })).toBe('schedule')
  })

  it('keeps unknown for an author that still has an id', () => {
    expect(revisionAuthorName(t, { id: 'u1', name: null })).toBe('revisions.unknownAuthor')
  })
})
