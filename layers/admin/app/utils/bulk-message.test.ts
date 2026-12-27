import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { InboxMessage } from './inbox'
import { finishedJobOf, finishedJobText, jobResultLink } from './bulk-message'

const t = catalogTranslate('en')
const message = (params: InboxMessage['params'], type = 'bulk.finished'): InboxMessage => ({
  id: 'm1',
  type,
  createdAt: 1,
  read: false,
  params: { action: 'publish', collection: 'pages', jobId: 'j1', state: 'finished', failed: 3, ...params },
})
const textOf = (params: InboxMessage['params']) => {
  const job = finishedJobOf(message(params))
  return job === undefined ? undefined : finishedJobText(t, job, 'Publish', 'Pages')
}

describe('the message about a job that did not get everything done', () => {
  it('says which job it was and how many entries failed', () => {
    expect(textOf({})).toEqual({
      text: 'The job “Publish” in “Pages” has ended, but not everything is done.',
      detail: 'Entries with errors: 3',
    })
  })

  it('says of a cancelled or halted job with failures also that the rest was not carried out', () => {
    expect(textOf({ state: 'cancelled' })).toEqual({
      text: 'The job “Publish” in “Pages” was cancelled.',
      detail: 'Entries with errors: 3. The rest was not carried out.',
    })
    expect(textOf({ state: 'stopped', collection: 'media' })?.detail).toBe(
      'Files with errors: 3. The rest was not carried out.',
    )
  })

  it('says of a halted job without a failure that part of it was not carried out', () => {
    expect(textOf({ state: 'stopped', failed: 0 })).toEqual({
      text: 'The job “Publish” in “Pages” was halted.',
      detail: 'Part of it was not carried out.',
    })
  })

  it('counts files as files, and takes a state it does not know for an end', () => {
    expect(textOf({ collection: 'media', state: 'faded' })).toEqual({
      text: 'The job “Publish” in “Pages” has ended, but not everything is done.',
      detail: 'Files with errors: 3',
    })
  })

  it('leads to the result of the job in the list it ran in', () => {
    expect(jobResultLink({ collection: 'pages', id: 'j 1' })).toBe('/admin/pages?job=j%201')
    expect(jobResultLink({ collection: 'media', id: 'j1' })).toBe('/admin/media?job=j1')
  })

  it('is no message of another type, nor one that names no job', () => {
    expect(finishedJobOf(message({}, 'transfer.finished'))).toBeUndefined()
    expect(finishedJobOf({ ...message({}), params: { action: 'publish' } })).toBeUndefined()
  })
})
