import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { capabilityResolver } from '../../utils/capabilities'
import { fakeDeps, fullAccessSchema } from '../__fixtures__/fake-deps'
import type { EditFormPort, SaveOutcome } from '../types'
import { writeForm } from './api'

const verbs = {
  workingCopy: { method: 'GET', path: '/admin/blog/:id/working-copy' },
  saveWorkingCopy: { method: 'PUT', path: '/admin/blog/:id/working-copy' },
  applyWorkingCopy: { method: 'POST', path: '/admin/blog/:id/working-copy/apply' },
  discardWorkingCopy: { method: 'DELETE', path: '/admin/blog/:id/working-copy' },
}
const capabilities = capabilityResolver(
  boundaryCast<AdminSchema>(
    {
      ...fullAccessSchema,
      collections: fullAccessSchema.collections.map((collection) =>
        collection.name === 'blog'
          ? { ...collection, capabilities: { ...collection.capabilities, ...verbs } }
          : collection,
      ),
    },
    'json',
  ),
)

function form(
  copy: boolean,
  dirty: string[],
  rebase: { copyUpdatedAt: number } | null = null,
  expected = 30,
): EditFormPort {
  const all = ['title', 'body', 'status']
  return boundaryCast<EditFormPort>(
    {
      collection: 'blog',
      id: 'a1',
      mode: 'multi',
      workflow: () => ({ field: 'status', live: 'published', draft: 'draft' }),
      fieldKeys: () => all,
      dirtyKeys: () => dirty,
      bodyFor: (keys: string[]) => Object.fromEntries(keys.map((key) => [key, `v-${key}`])),
      expectedUpdatedAt: () => expected,
      writesCopy: () => copy,
      copyRebase: () => rebase,
    },
    'host',
  )
}

function outcome(): SaveOutcome {
  return { record: null, events: null, failure: null, failed: false }
}

describe('writeForm into a working copy', () => {
  it('sends every field but the status to the copy route, with the updatedAt the form holds', async () => {
    const { deps, calls } = fakeDeps([{ snapshot: {}, updatedAt: 31 }], capabilities)
    const out = outcome()
    await writeForm(deps, form(true, ['title']), out)
    expect(calls).toEqual([
      {
        route: { method: 'PUT', path: '/admin/blog/a1/working-copy' },
        body: { title: 'v-title', body: 'v-body' },
        query: { expectedUpdatedAt: 30 },
      },
    ])
    expect(out.failed).toBe(false)
    expect(out.record).toMatchObject({ updatedAt: 31 })
  })

  it('writes the entry itself, with the dirty fields only, when the save does not go into a copy', async () => {
    const { deps, calls } = fakeDeps([{ id: 'a1', updatedAt: 40 }], capabilities)
    await writeForm(deps, form(false, ['status']), outcome())
    expect(calls).toEqual([
      { route: { method: 'PATCH', path: '/blog/a1' }, body: { status: 'v-status' }, query: { expectedUpdatedAt: 30 } },
    ])
  })

  it('checks the copy against its own updatedAt and names the page it was merged against while a copy is merged onto a changed page', async () => {
    const { deps, calls } = fakeDeps([{ snapshot: {}, updatedAt: 52 }], capabilities)
    await writeForm(deps, form(true, ['title'], { copyUpdatedAt: 30 }, 50), outcome())
    expect(calls[0]).toMatchObject({
      route: { method: 'PUT', path: '/admin/blog/a1/working-copy' },
      query: { expectedUpdatedAt: 30, rebaseOnto: 50 },
    })
  })
})
