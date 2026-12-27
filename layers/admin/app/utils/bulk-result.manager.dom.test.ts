import { afterEach, beforeEach, expect, it } from 'vitest'
import type { BulkJob } from '#kestrel-admin/types/api'
import { de } from '../i18n/de'
import { interpolate } from '../i18n/translate'
import { bulkJobText, jobRequestFailure } from './bulk-jobs'
import { resultReason } from './bulk-result'
import { fixOf } from './display-text'
import { holdSystemManager } from './reason-text'

const t = (key: string, params?: Record<string, unknown>) =>
  interpolate((de as Record<string, string>)[key] ?? key, params)

beforeEach(() => holdSystemManager(true))
afterEach(() => holdSystemManager(false))

it('names the run and the text of the server of a failed entry to somebody who manages the system', () => {
  const broken = {
    id: 'a',
    ok: false,
    status: 500,
    code: 'INTERNAL',
    message: 'content/default: boom',
    runId: 'r1',
    reached: true,
  }
  expect(resultReason(t, broken).technical).toEqual([
    { text: 'boom', server: true },
    { text: de['error.idSegment'].replace('{id}', 'r1'), errorId: 'r1' },
  ])
})

it('sends somebody who manages the system to the server log after an error of the server', () => {
  const said = jobRequestFailure(
    t,
    { status: 500, code: 'INTERNAL', message: 'boom', reached: true },
    de['bulkJob.cancelFailed'],
  )
  expect(said).toBe(`${de['bulkJob.cancelFailed']} ${de['reason.serverError']} ${de['reason.details.admin']}`)
  expect(fixOf(said)).toBeUndefined()
})

it('adds the text of the server to a stop without words for somebody who manages the system', () => {
  const job: BulkJob = {
    id: 'j1',
    action: 'publish',
    collection: 'pages',
    body: {},
    query: {},
    total: 25,
    done: 4,
    failed: 0,
    open: 21,
    retryable: 0,
    state: 'stopped',
    stop: { code: 'quota', message: 'the quota is used up', fix: 'raise it' },
  }
  expect(bulkJobText(t, job, { kind: 'publish' }).text.technical).toEqual([
    { text: 'the quota is used up; raise it', server: true },
  ])
})
