import { afterEach, expect, it, vi } from 'vitest'
import type { BulkJob } from '#kestrel-admin/types/api'
import { HIDDEN_JOBS_KEY, readHiddenJobs, stillHidden, storeHiddenJobs } from './hidden-jobs'

const job = (over: Partial<BulkJob> = {}): BulkJob => ({ id: 'j1', action: 'publish', collection: 'pages', body: {}, query: {}, total: 25, done: 22, failed: 3, open: 0, retryable: 0, state: 'finished', expiresAt: 9, ...over })

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it.each(['', 'null', '[1]', '"x"', '{"j1":3}', '{broken'])('reads %j as nothing hidden', (stored) => {
  localStorage.setItem(HIDDEN_JOBS_KEY, stored)
  expect(readHiddenJobs()).toEqual({})
})

it('works without storage', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
  expect(() => storeHiddenJobs({ j1: '' })).not.toThrow()
  expect(readHiddenJobs()).toEqual({})
})

it('keeps what is unchanged, and what a list of some jobs does not name', () => {
  const hidden = { j1: '22/3/0', j2: '', gone: '1/1/0' }
  expect(stillHidden(hidden, [job(), job({ id: 'j2' })], true)).toEqual({ j1: '22/3/0' })
  expect(stillHidden(hidden, [job({ done: 21, failed: 4 })], false)).toEqual({ j2: '', gone: '1/1/0' })
})
