import { describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { DeliveryEntry, RedirectsMatchAnswer } from '../types/api'
import type { ActionDeps } from '../actions/types'
import { withKeptAddress } from './kept-address'

const entry = (over: Partial<DeliveryEntry> = {}) => boundaryCast<DeliveryEntry>({ type: 'pages', docId: 'p', locale: 'de', state: 'error', path: '/alt', failedPath: '/neu', error: 'x', ...over }, 'json')
const rule = { from: '/alt', to: '/team', status: 301 as const, row: 1 }

function site(options: { answer?: RedirectsMatchAnswer['matches'][number]['rule'] | Error, allowed?: boolean, feature?: boolean } = {}) {
  const { answer = null, allowed = true, feature = true } = options
  const api = vi.fn((_route: unknown, _request?: unknown) => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ matches: [{ path: '/alt', rule: answer }], skippedRules: [] })))
  const capabilities = { has: (name: string) => allowed && feature && name === 'matchRedirects', route: () => ({ method: 'POST', path: '/admin/redirects/match' }) }
  const deps = boundaryCast<Pick<ActionDeps, 'api' | 'capabilities' | 'hasFeature'>>({ api, capabilities, hasFeature: (name: string) => name !== 'redirects' || feature }, 'host')
  return { api, read: (entries: DeliveryEntry[]) => withKeptAddress(deps, entries) }
}

describe('withKeptAddress', () => {
  it('keeps the previous address of a failed move no redirect rule covers', async () => {
    const { api, read } = site()
    expect(await read([entry()])).toEqual([{ ...entry(), keepsPrevious: true }])
    expect(api).toHaveBeenCalledExactlyOnceWith({ method: 'POST', path: '/admin/redirects/match' }, { body: { paths: ['/alt'] }, quiet: true, changesNothing: true })
  })

  it('needs no rules to ask on a site without redirects', async () => {
    const { api, read } = site({ feature: false })
    expect(await read([entry()])).toEqual([{ ...entry(), keepsPrevious: true }])
    expect(api).not.toHaveBeenCalled()
  })

  it.each([
    ['a rule redirects the address', { answer: rule }],
    ['the role may not read the rules', { allowed: false }],
    ['the rules cannot be read', { answer: new Error('offline') }],
  ])('claims nothing when %s', async (_name, options) => {
    expect(await site(options).read([entry()])).toEqual([entry()])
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
