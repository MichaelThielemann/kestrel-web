import { describe, expect, it } from 'vitest'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import { runTransition, scheduleTransition, unscheduleTransition } from './workflow'
import { fakeDeps } from './__fixtures__/fake-deps'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'

const transition: AdminTransition = {
  name: 'publish',
  from: ['draft'],
  to: 'published',
  comment: 'optional',
  run: { method: 'POST', path: '/admin/pages/:id/transitions/publish' },
  schedule: { method: 'PUT', path: '/admin/pages/:id/transitions/publish/schedule' },
  unschedule: { method: 'DELETE', path: '/admin/pages/:id/transitions/publish/schedule' },
}

const apiError = (status: number, message: string, details?: Record<string, unknown>) =>
  Object.assign(new Error(message), {
    status,
    name: 'ApiError',
    data: {
      error: message,
      code: status === 409 ? 'CONFLICT' : 'VALIDATION',
      retryable: false,
      ...(details ? { details } : {}),
    },
  })

const base = { collection: 'pages', id: 'p 1', transition, action: 'Publish', locale: 'de' }

describe('runTransition', () => {
  it('calls the transition route with the language, the version read and the comment', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 'p 1' }])
    const result = await runAction(runTransition, {
      deps,
      ...base,
      expectedUpdatedAt: 7,
      stateAfter: 'Published',
      comment: 'ready',
    })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'POST', path: '/admin/pages/p%201/transitions/publish' },
        body: { comment: 'ready' },
        query: { locale: 'de', expectedUpdatedAt: 7 },
      },
    ])
    expect(toast.success).toHaveBeenCalledWith('workflow.moved:{"state":"Published"}')
  })

  it('says what was corrected in the comment in the same toast, and alone where the step itself is said elsewhere', async () => {
    const answer = {
      id: 'p 1',
      _corrected: { corrections: [{ path: '/comment', written: 'ready', changes: ['edge-white-space'] }], total: 1 },
    }
    const lines = ['workflow.commentLabel: corrections.edgeWhiteSpace']
    const { deps, toast } = fakeDeps([answer, answer])
    for (const quiet of [false, true])
      await runAction(runTransition, {
        deps,
        ...base,
        expectedUpdatedAt: 7,
        stateAfter: 'Published',
        comment: ' ready',
        quiet,
      })

    expect(toast.success.mock.calls).toEqual([
      [{ message: 'workflow.moved:{"state":"Published"}. corrections.alongLead', lines }, 0],
    ])
    expect(toast.info.mock.calls).toEqual([[{ message: 'corrections.lead', lines }, 0]])
  })

  it('sends no comment when there is none and no version an editor of the project does not name', async () => {
    const { deps, calls } = fakeDeps([{}])
    await runAction(runTransition, { deps, ...base, expectedUpdatedAt: undefined, stateAfter: 'Published' })

    expect(calls[0]).toMatchObject({ body: {}, query: { locale: 'de' } })
  })

  it('sends nothing for an entry whose version the account does not see, and says why', async () => {
    const { deps, calls, toast } = fakeDeps([{}])
    const result = await runAction(runTransition, { deps, ...base, expectedUpdatedAt: null, stateAfter: 'Published' })

    expect(result.ok).toBe(false)
    expect(calls).toEqual([])
    expect(JSON.stringify(toast.error.mock.calls)).toContain('error.versionHidden')
  })

  it('says the entry changed when the answer is a stale conflict, and tells the editor', async () => {
    let stale = 0
    const { deps, toast } = fakeDeps([apiError(409, 'stale', { reason: 'stale', updatedAt: 9 })])
    const result = await runAction(runTransition, {
      deps,
      ...base,
      expectedUpdatedAt: 7,
      stateAfter: 'Published',
      onStale: () => {
        stale += 1
      },
    })

    expect(result.ok).toBe(false)
    expect(stale).toBe(1)
    expect(toast.error).toHaveBeenCalledWith('workflow.stale')
  })

  it('ends the failure sentence with a full stop whatever detail the server gave', async () => {
    const { deps, toast } = fakeDeps([
      apiError(422, 'title is required', { fields: [{ field: 'title', message: 'required' }] }),
    ])
    await runAction(runTransition, { deps, ...base, expectedUpdatedAt: 7, stateAfter: 'Published' })

    const message = String(toast.error.mock.calls[0]?.[0])
    expect(message).toContain('Title: validation.required')
    expect(message.endsWith('.')).toBe(true)
  })

  it('names the language a step cannot take live, and what to fill in', async () => {
    const field = (reason: string) => [{ field: 'slug', message: 'server text', reason, locale: 'de' }]
    const { deps, toast } = fakeDeps([
      apiError(400, 'server text', { fields: field('ownSlugMissing') }),
      apiError(400, 'server text', { fields: field('translationIncomplete'), reason: 'translationFieldsEmpty' }),
    ])
    for (let i = 0; i < 2; i++)
      await runAction(runTransition, {
        deps: { ...deps, t: catalogTranslate('de') },
        ...base,
        action: 'Veröffentlichen',
        expectedUpdatedAt: 7,
        stateAfter: 'Published',
      })

    expect(toast.error.mock.calls[0]?.[0]).toEqual({
      message: 'Nicht ausgeführt: Veröffentlichen. Der Eintrag bleibt, wie er war. In DE fehlt die Adresse.',
      fix: 'Die Adresse in DE eintragen.',
    })
    expect(toast.error.mock.calls[1]?.[0]).toEqual({
      message: 'Nicht ausgeführt: Veröffentlichen. Der Eintrag bleibt, wie er war. In DE sind übersetzte Felder leer.',
      fix: 'Die leeren Felder in DE ausfüllen.',
    })
  })

  it('does not report success when the transition is refused', async () => {
    const { deps, toast } = fakeDeps([apiError(409, 'blocked', { reason: 'blocked', code: 'sameActor' })])
    const result = await runAction(runTransition, { deps, ...base, expectedUpdatedAt: 7, stateAfter: 'Published' })

    expect(result.ok).toBe(false)
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledTimes(1)
  })
})

describe('scheduleTransition', () => {
  it('puts the time as milliseconds to the schedule route', async () => {
    const { deps, calls, toast } = fakeDeps([{ id: 's1' }])
    const result = await runAction(scheduleTransition, { deps, ...base, at: 1_800_000_000_000, when: 'Mon 12:00' })

    expect(result.ok).toBe(true)
    expect(calls).toEqual([
      {
        route: { method: 'PUT', path: '/admin/pages/p%201/transitions/publish/schedule' },
        body: { at: 1_800_000_000_000 },
        query: { locale: 'de' },
      },
    ])
    expect(toast.success).toHaveBeenCalledWith('workflow.scheduleSaved:{"action":"Publish","when":"Mon 12:00"}')
  })

  it('shows the refusal when the time is not accepted', async () => {
    const { deps, toast } = fakeDeps([apiError(400, 'at must be in the future')])
    const result = await runAction(scheduleTransition, { deps, ...base, at: 1, when: 'x' })

    expect(result.ok).toBe(false)
    expect(toast.error).toHaveBeenCalledTimes(1)
  })
})

describe('unscheduleTransition', () => {
  it('deletes the schedule of the transition', async () => {
    const { deps, calls, toast } = fakeDeps([{ removed: true }])
    const result = await runAction(unscheduleTransition, {
      deps,
      collection: 'pages',
      id: 'p 1',
      transition,
      locale: 'de',
    })

    expect(result.ok).toBe(true)
    expect(calls[0]?.route).toEqual({ method: 'DELETE', path: '/admin/pages/p%201/transitions/publish/schedule' })
    expect(toast.success).toHaveBeenCalledWith('workflow.unscheduled')
  })
})
