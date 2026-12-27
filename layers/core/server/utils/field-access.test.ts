import { createAuthzRoles } from '@michaelthielemann/kestrel-authz-roles/impl'
import { configSchema } from '@michaelthielemann/kestrel-authz-roles'
import { describe, expect, it, vi } from 'vitest'
import { askedFieldAccess, fieldAccessOf } from './field-access'

const modules = (config: Record<string, unknown>) => [{ use: '@michaelthielemann/kestrel-authz-roles', config }]
const account = (...roles: string[]) => ({
  runId: 'r1',
  status: 200,
  result: { id: 'u1', claims: { username: 'edda', roles } },
})
const grants = {
  roles: { admin: ['*'], editor: ['*'], writer: ['*'], ' guest ': ['*'] },
  anonymousFields: { pages: ['slug'], blog: ['title', 'seo'] },
  fields: {
    editor: { pages: ['title', 'seo.title', 'tags[]'] },
    writer: { pages: ['body', 'seo'], media: ['alt', 'variants[].path'] },
    ' guest ': { pages: ['title'], blog: ['body'] },
  },
}

describe('fieldAccessOf', () => {
  it("names the fields the account's roles and visitors see whole, never one it sees in part", () => {
    expect(fieldAccessOf(modules(grants), account('editor'))('pages')).toEqual(['title', 'tags', 'slug'])
    expect(fieldAccessOf(modules(grants), account('editor', 'writer'))('pages')).toEqual([
      'title',
      'tags',
      'body',
      'seo',
      'slug',
    ])
  })

  it('is every field as soon as one role has no grant for the resource', () => {
    const access = fieldAccessOf(modules(grants), account('editor', 'writer'))
    expect([access('media'), access('blog')]).toEqual(['all', 'all'])
    expect(fieldAccessOf(modules(grants), account('editor', 'admin'))('pages')).toBe('all')
  })

  it('agrees with the module that holds the grants, for every pair of roles', () => {
    const authz = createAuthzRoles(configSchema.parse(grants))
    const names = ['admin', 'editor', 'writer', 'guest', 'unknown']
    for (const pair of names
      .flatMap((first) => names.map((second) => [first, second]))
      .filter((roles) => roles.some((role) => role !== 'unknown'))) {
      const access = fieldAccessOf(modules(grants), account(...pair))
      for (const resource of ['pages', 'blog', 'media', 'users']) {
        const tree = authz.fieldsFor({ id: 'u1', claims: { roles: pair } }, resource)
        const expected =
          tree === 'all' ? tree : [...(tree ?? [])].flatMap(([name, whole]) => (whole === true ? [name] : [])).sort()
        const found = access(resource)
        expect(found === 'all' ? found : [...found].sort(), `${pair.join('+')} on ${resource}`).toEqual(expected)
      }
    }
  })

  it('is every field without an account, a role module or a config that parses', () => {
    expect(fieldAccessOf(modules(grants), { result: { id: 'u1' } })('pages')).toBe('all')
    expect(fieldAccessOf([], account('editor'))('pages')).toBe('all')
    expect(fieldAccessOf(modules({ ...grants, roles: 'all' }), account('editor'))('pages')).toBe('all')
  })
})

describe('askedFieldAccess', () => {
  it.each([401, 500, 503])(
    'hands on a run that failed with %i, since what the account sees is then unknown',
    async (status) => {
      const failed = { runId: 'r2', status, error: 'no answer' }
      expect(await askedFieldAccess(modules(grants), () => Promise.resolve(failed))).toEqual({ failed })
    },
  )

  it('reads the grants of the account that answered', async () => {
    const asked = await askedFieldAccess(modules(grants), () => Promise.resolve(account('editor')))
    expect('access' in asked && asked.access('pages')).toEqual(['title', 'tags', 'slug'])
  })

  it('asks for nobody where no role has a field grant', async () => {
    const ask = vi.fn(() => Promise.resolve(account('editor')))
    for (const config of [modules({ ...grants, fields: {} }), modules({ roles: grants.roles }), []]) {
      const asked = await askedFieldAccess(config, ask)
      expect('access' in asked && asked.access('pages')).toBe('all')
    }
    expect(ask).not.toHaveBeenCalled()
  })
})
