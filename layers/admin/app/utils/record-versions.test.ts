import { describe, expect, it } from 'vitest'
import { fakeDeps, fullAccessSchema } from '../actions/__fixtures__/fake-deps'
import { capabilityResolver } from './capabilities'
import { readVersions } from './record-versions'

describe('readVersions', () => {
  it('takes the version an entry was listed with and reads only the others', async () => {
    const { deps, calls } = fakeDeps([{ id: 'b', updatedAt: 9 }])
    const versions = await readVersions(deps, 'pages', ['a', 'b'], (id) => (id === 'a' ? 5 : null))
    expect([...versions]).toEqual([
      ['a', 5],
      ['b', 9],
    ])
    expect(calls.map((call) => call.route.path)).toEqual(['/admin/pages/b'])
  })

  it('knows no version where the read failed or answered none', async () => {
    const { deps } = fakeDeps([new Error('down'), { id: 'b' }])
    expect([...(await readVersions(deps, 'pages', ['a', 'b'], () => null))]).toEqual([
      ['a', null],
      ['b', null],
    ])
  })

  it('leaves out an entry the account may not read', async () => {
    const { deps, calls } = fakeDeps(
      [],
      capabilityResolver({
        ...fullAccessSchema,
        collections: fullAccessSchema.collections.map((collection) => ({ ...collection, capabilities: {} })),
      }),
    )
    expect([...(await readVersions(deps, 'pages', ['a'], () => null))]).toEqual([])
    expect(calls).toEqual([])
  })
})
