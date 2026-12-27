import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { DeliveryEntry, RedirectsMatchAnswer } from '../types/api'
import type { ActionDeps } from '../actions/types'
import { withKeptAddress } from './kept-address'

const entry = (over: Partial<DeliveryEntry> = {}) =>
  boundaryCast<DeliveryEntry>(
    { type: 'pages', docId: 'p', locale: 'de', state: 'error', path: '/alt', failedPath: '/neu', error: 'x', ...over },
    'json',
  )
const rule = { from: '/alt', to: '/team', status: 301 as const, row: 1 }

type Rule = RedirectsMatchAnswer['matches'][number]['rule']

function site(
  options: { answer?: ((path: string) => Rule) | Error; allowed?: boolean; feature?: boolean; keeps?: boolean } = {},
) {
  const { answer = () => null, allowed = true, feature = true, keeps = true } = options
  const api = vi.fn((_route: unknown, request: { body: { paths: string[] } }) =>
    answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve({
          matches: request.body.paths.map((path) => ({ path, rule: answer(path) })),
          skippedRules: [],
        }),
  )
  const capabilities = {
    has: (name: string) => allowed && feature && name === 'matchRedirects',
    route: () => ({ method: 'POST', path: '/admin/redirects/match' }),
  }
  const deps = boundaryCast<Pick<ActionDeps, 'api' | 'capabilities' | 'hasFeature' | 'keepsPreviousAddress'>>(
    {
      api,
      capabilities,
      keepsPreviousAddress: () => keeps,
      hasFeature: (name: string) => name !== 'redirects' || feature,
    },
    'host',
  )
  return {
    api,
    read: (entries: DeliveryEntry[], asked?: Parameters<typeof withKeptAddress>[2]) =>
      withKeptAddress(deps, entries, asked),
  }
}

describe('withKeptAddress', () => {
  it('keeps the previous address of a failed move no redirect rule covers', async () => {
    const { api, read } = site()
    expect(await read([entry()])).toEqual([{ ...entry(), keepsPrevious: true }])
    expect(api).toHaveBeenCalledExactlyOnceWith(
      { method: 'POST', path: '/admin/redirects/match' },
      { body: { paths: ['/alt'] }, quiet: true, changesNothing: true },
    )
  })

  it('asks about all addresses at once, the way it is told to', async () => {
    const { api, read } = site()
    const asked = await read([entry(), entry({ path: '/b' }), entry({ failedPath: '/alt' })], { background: true })
    expect(asked.map((answered) => answered.keepsPrevious)).toEqual([true, true, undefined])
    expect(api).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      body: { paths: ['/alt', '/b'] },
      background: true,
      changesNothing: true,
    })
  })

  it('tells the covered addresses of one answer from the others', async () => {
    const { read } = site({ answer: (path) => (path === '/b' ? rule : null) })
    expect((await read([entry(), entry({ path: '/b' })])).map((answered) => answered.keepsPrevious)).toEqual([
      true,
      undefined,
    ])
  })

  it('needs no rules to ask on a site without redirects', async () => {
    const { api, read } = site({ feature: false })
    expect(await read([entry()])).toEqual([{ ...entry(), keepsPrevious: true }])
    expect(api).not.toHaveBeenCalled()
  })

  it.each([
    ['a rule redirects the address', { answer: () => rule }],
    ['the role may not read the rules', { allowed: false }],
    ['the rules cannot be read', { answer: new Error('offline') }],
  ])('claims nothing when %s', async (_name, options) => {
    expect(await site(options).read([entry()])).toEqual([entry()])
  })

  it('neither claims nor asks anything on a site that redirects a moved page before it is delivered', async () => {
    const { api, read } = site({ keeps: false })
    expect(await read([entry()])).toEqual([entry()])
    expect(api).not.toHaveBeenCalled()
  })

  it.each([
    ['a page whose address did not change', { failedPath: '/alt' }],
    ['a page another entry took the previous address of', { path: null }],
    ['a delivered page', { state: 'live' as const, failedPath: undefined }],
  ])('asks nothing about %s', async (_name, over) => {
    const { api, read } = site()
    expect(await read([entry(over)])).toEqual([entry(over)])
    expect(api).not.toHaveBeenCalled()
  })
})
