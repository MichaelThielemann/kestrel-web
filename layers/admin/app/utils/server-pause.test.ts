import { describe, expect, it, vi } from 'vitest'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { de } from '../i18n/de'
import { en } from '../i18n/en'
import { answeredMessage, apiErrorDisplay, retryableMessage } from './api-failure'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { entryFailure } from './bulk-result'
import { messageOf, fixOf, technicalOf } from './display-text'
import { pauseOf, pauseText, watchedText } from './server-pause'

const admin = vi.hoisted(() => ({ value: false }))

vi.mock('./reason-text', async (original) => ({
  ...(await original<typeof import('./reason-text')>()),
  seesServerDetail: () => admin.value,
}))

const catalogs = { de, en }
const building = { reason: 'reference-index-building', done: 48, total: 100, retryAfterSeconds: 5 }
const answer = {
  status: 503,
  code: 'TRANSIENT',
  retryable: true,
  step: 'references.guard:media',
  message: 'references/default: the reference index cannot be read',
  details: building,
}

describe.each(['de', 'en'] as const)('a 503 with a reason (%s)', (lang) => {
  const t = catalogTranslate(lang)
  const words = catalogs[lang]

  it('reads as the lead, the cause with how far it is, and the fix apart', () => {
    const said = answeredMessage(t, answer, 'Lead.')
    expect(messageOf(said)).toBe(`Lead. ${words['pause.indexBuilding.percent'].replace('{percent}', '48')}`)
    expect(fixOf(said)).toBe(words['pause.wait.fix'])
  })

  it('leaves the percentage out while nothing is counted yet', () => {
    const said = answeredMessage(t, { ...answer, details: { ...building, done: 0, total: 0 } }, '')
    expect(messageOf(said)).toBe(words['pause.indexBuilding'])
  })

  it('says it failed and is repeated by itself', () => {
    const details: ApiErrorDetails = { ...building }
    Object.assign(details, { failed: true })
    const said = answeredMessage(t, { ...answer, details }, '')
    expect(messageOf(said)).toBe(words['pause.indexFailed'])
    expect(fixOf(said)).toBe(words['pause.indexFailed.fix'])
  })

  it('words a retryable answer the same way', () => {
    const said = retryableMessage(t, building, 'Lead.')
    expect(messageOf(said)).toContain(words['pause.indexBuilding.percent'].replace('{percent}', '48'))
  })

  it('shows the cause of the server for a reason it has no words for, never an unexpected error', () => {
    admin.value = true
    const said = answeredMessage(
      t,
      { ...answer, details: { reason: 'something-new' }, message: 'a new cause', retryable: false },
      'Lead.',
    )
    admin.value = false
    expect(messageOf(said)).toBe(`Lead. ${words['pause.unknown']}`)
    expect(technicalOf(said).map((part) => part.text)).toEqual(['a new cause'])
    expect(JSON.stringify(said)).not.toContain(words['reason.serverError'])
    expect(JSON.stringify(answeredMessage(t, { ...answer, details: { reason: 'something-new' } }, ''))).not.toContain(
      'references/default',
    )
  })

  it('reads as the pause through the error display too', () => {
    const error = new ApiError(503, answer.message, 'TRANSIENT', true, undefined, answer.step, building)
    expect(messageOf(apiErrorDisplay(t, error, 'Lead.'))).toContain(
      words['pause.indexBuilding.percent'].replace('{percent}', '48'),
    )
  })
})

describe.each(['de', 'en'] as const)('a 503 for a pending migration (%s)', (lang) => {
  const t = catalogTranslate(lang)
  const words = catalogs[lang]
  const pending = {
    status: 503,
    code: 'TRANSIENT',
    retryable: false,
    message: 'x',
    details: { reason: 'reference-index-migration-pending', migrations: ['0001-a', '0002-b'] },
  }

  it('tells an editor to inform an administrator, without the ids', () => {
    const said = answeredMessage(t, pending, '')
    expect(messageOf(said)).toBe(words['pause.migrationPending'])
    expect(fixOf(said)).toBe(words['pause.informAdmin.fix'])
    expect(technicalOf(said)).toEqual([])
  })

  it('tells an administrator to apply it and names the migrations', () => {
    admin.value = true
    const said = answeredMessage(t, pending, '')
    admin.value = false
    expect(fixOf(said)).toBe(words['pause.migrationPending.fix'])
    expect(technicalOf(said).map((part) => part.text)).toEqual(['0001-a, 0002-b'])
  })

  it('is not waited for and not offered again', () => {
    expect(pauseOf(pending)).toMatchObject({ retryable: false })
    expect(entryFailure({ id: 'a', ok: false, ...pending }, 'reason')).toMatchObject({ notRun: true, triable: false })
  })
})

describe.each(['de', 'en'] as const)('a 503 while the page addresses are rebuilt (%s)', (lang) => {
  const t = catalogTranslate(lang)
  const words = catalogs[lang]
  const details: ApiErrorDetails = { reason: 'site-paths-building', done: 1, total: 4, retryAfterSeconds: 5 }

  it('words a refused save with what is being built and how far it is', () => {
    const said = retryableMessage(t, details, 'Lead.')
    expect(messageOf(said)).toBe(`Lead. ${words['pause.pathsBuilding.percent'].replace('{percent}', '25')}`)
    expect(fixOf(said)).toBe(words['pause.wait.fix'])
  })

  it('leaves the percentage out while another process writes', () => {
    expect(messageOf(retryableMessage(t, { reason: 'site-paths-building' }, ''))).toBe(
      words['reason.site.site-paths-building'],
    )
  })

  it('says it failed and is repeated by itself', () => {
    const failed: ApiErrorDetails = { ...details }
    Object.assign(failed, { failed: true })
    expect(messageOf(retryableMessage(t, failed, ''))).toBe(words['pause.pathsFailed'])
  })
})

describe('pauseOf', () => {
  it('reads the progress and how long to wait', () => {
    expect(pauseOf(answer)).toEqual({
      reason: 'reference-index-building',
      done: 48,
      total: 100,
      failed: false,
      retryAfterSeconds: 5,
      retryable: true,
    })
  })

  it.each([
    ['another status', { ...answer, status: 409 }],
    ['an answer that never reached the server', { ...answer, reached: false }],
    ['a reason of another module', { ...answer, details: { reason: 'body-budget' } }],
    ['no reason', { ...answer, details: {} }],
  ])('is null for %s', (_case, trace) => {
    expect(pauseOf(trace)).toBeNull()
  })

  it('keeps the text of the server out of what a pause says', () => {
    const t = catalogTranslate('en')
    expect(pauseText(t, pauseOf(answer)!).message).not.toContain('references/default')
  })
})

describe('an entry of a run that met the pause', () => {
  it('counts as not run, to be tried again', () => {
    const failure = entryFailure({ id: 'a', ok: false, ...answer }, 'reason')
    expect(failure).toMatchObject({ notRun: true, triable: true })
  })
})

describe.each(['de', 'en'] as const)('in a view that asks again by itself (%s)', (lang) => {
  const words = catalogs[lang]
  const said = { message: 'Cause.', fix: words['pause.wait.fix'] }
  const pause = { reason: 'reference-index-building', failed: false, retryable: true, retryAfterSeconds: 5 }
  const t = catalogTranslate(lang)

  it('says the view updates, not that the person should try again', () => {
    expect(messageOf(watchedText(t, said, pause))).toBe(`Cause. ${words['pause.auto']}`)
    expect(fixOf(watchedText(t, said, pause))).toBeUndefined()
  })

  it('says of files only that nothing can be deleted for good, since a move to the trash stays open', () => {
    for (const reason of ['reference-index-building', 'reference-index-migration-pending']) {
      const message = pauseText(t, { ...pause, reason }, true).message
      expect(message.endsWith(words['pause.noFinalDelete'])).toBe(true)
      expect(message).not.toBe(pauseText(t, { ...pause, reason }).message)
    }
  })

  it('keeps the fix where a person has to act', () => {
    expect(watchedText(t, said, { ...pause, failed: true })).toBe(said)
    expect(watchedText(t, said, { ...pause, retryable: false })).toBe(said)
    expect(watchedText(t, said, null)).toBe(said)
  })

  it('says what is locked for a missing migration as for a rebuild', () => {
    const locked = words['pause.indexBuilding'].split('. ').slice(1).join('. ')
    expect(words['pause.migrationPending']).toContain(locked)
  })
})

describe.each(['de', 'en'] as const)('a publish or a rebuild that waits for the page addresses (%s)', (lang) => {
  const t = catalogTranslate(lang)
  const words = catalogs[lang]
  const said = (reason: string) => answeredMessage(t, { status: 503, retryable: true, details: { reason } }, '')

  it.each([
    ['rebuild-outdated', 'reason.site.rebuild-outdated', 'reason.site.rebuild-outdated.fix'],
    ['paths-building', 'reason.delivery.paths-building', 'reason.delivery.paths-building.fix'],
    ['paths-failed', 'reason.delivery.paths-failed', 'pause.informAdmin.fix'],
    ['paths-stopping', 'reason.delivery.paths-stopping', 'reason.delivery.paths-stopping.fix'],
  ] as const)('says cause and fix for %s', (reason, cause, fix) => {
    expect(messageOf(said(reason))).toBe(words[cause])
    expect(fixOf(said(reason))).toBe(words[fix])
  })

  it.each(['paths-building', 'paths-failed', 'paths-stopping'])(
    'words %s with the verb of the button that renders everything',
    (reason) => {
      admin.value = true
      const verb = lang === 'de' ? /gerendert|rendern/ : /render/i
      expect(messageOf(said(reason))).toMatch(verb)
      expect(fixOf(said(reason))).toMatch(verb)
      admin.value = false
    },
  )

  it('sends an administrator to the log where the addresses failed', () => {
    admin.value = true
    expect(fixOf(said('paths-failed'))).toBe(words['reason.delivery.paths-failed.adminFix'])
    admin.value = false
  })
})
