import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { ActionDeps } from '../actions/types'
import { canRestoreStored } from './stored-version'

const VERBS = ['revisions', 'revision', 'restoreRevision']

function depsWith(answers: { list?: unknown; detail?: unknown }, verbs = VERBS) {
  const api = vi.fn((route: { path: string }, _options: unknown) => {
    const answer = route.path === 'revisions' ? answers.list : answers.detail
    return answer === undefined ? Promise.reject(new Error('down')) : Promise.resolve(answer)
  })
  return {
    api,
    deps: boundaryCast<ActionDeps>(
      {
        api,
        capabilities: {
          hasVerb: (_: string, verb: string) => verbs.includes(verb),
          verbRoute: (_: string, verb: string) => ({ method: 'GET', path: verb }),
        },
      },
      'json',
    ),
  }
}
const ask = (deps: ActionDeps, more: { kept?: number; adds?: number } = {}) =>
  canRestoreStored(deps, {
    collection: 'pages',
    id: 'p1',
    locale: 'de',
    kept: 50,
    adds: 1,
    isStored: (snapshot) => snapshot.text === 'stored',
    ...more,
  })
const list = (more: Record<string, unknown> = {}) => ({
  items: [{ id: 'r9', skipped: false, live: false, label: null, ...more }],
  total: 1,
})

describe('canRestoreStored', () => {
  it('is true when the newest version holds what is stored', async () => {
    const { api, deps } = depsWith({ list: list(), detail: { snapshot: { text: 'stored' } } })
    expect(await ask(deps)).toBe(true)
    expect(api.mock.calls[0]?.[1]).toMatchObject({ query: { locale: 'de', limit: 1, offset: 0 } })
  })

  it('waits no longer than two seconds for each answer', async () => {
    const { api, deps } = depsWith({ list: list(), detail: { snapshot: { text: 'stored' } } })
    await ask(deps)
    expect(api.mock.calls.map(([, options]) => options)).toEqual([
      expect.objectContaining({ timeout: 2000 }),
      expect.objectContaining({ timeout: 2000 }),
    ])
  })

  it.each([
    [1, 1, {}, false],
    [2, 1, {}, true],
    [2, 2, {}, false],
    [3, 2, {}, true],
    [1, 2, { live: true }, true],
    [1, 2, { label: 'Before the move' }, true],
  ])(
    'with %i versions kept and %i added by the write, for a version with %o, is %s',
    async (kept, adds, version, answer) => {
      expect(
        await ask(depsWith({ list: list(version), detail: { snapshot: { text: 'stored' } } }).deps, { kept, adds }),
      ).toBe(answer)
    },
  )

  it.each([
    ['the record has no version yet', { list: { items: [], total: 0 } }],
    ['the content of the version was too large to keep', { list: list({ skipped: true }) }],
    ['the version is older than what is stored', { list: list(), detail: { snapshot: { text: 'older' } } }],
    ['the version is kept without its content', { list: list(), detail: { snapshot: null } }],
  ])('is false when %s', async (_name, answers) => {
    expect(await ask(depsWith(answers).deps)).toBe(false)
  })

  it.each(VERBS)('is false without a request for someone who lacks the right to %s', async (verb) => {
    const { api, deps } = depsWith(
      { list: list() },
      VERBS.filter((one) => one !== verb),
    )
    expect(await ask(deps)).toBe(false)
    expect(api).not.toHaveBeenCalled()
  })

  it.each([
    ['list', {}],
    ['content', { list: list() }],
  ])('does not know when the %s of the versions cannot be read', async (_name, answers) => {
    expect(await ask(depsWith(answers).deps)).toBeNull()
  })
})
