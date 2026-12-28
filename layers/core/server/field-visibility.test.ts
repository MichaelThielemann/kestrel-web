import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import {
  PASSWORD,
  bootInstance,
  playgroundRoles,
  run,
  type Input,
  type Instance,
  type RoleConfig,
} from './__fixtures__/route-permissions'
import { versionIn } from './__fixtures__/versioned'

interface Item {
  id: string
  [field: string]: unknown
}

interface Sample {
  published: string[]
  draft: string
  trashed: string
}

const ENTRIES: Record<'pages' | 'blog' | 'team', (mark: string, rank: number) => Record<string, unknown>> = {
  pages: (mark, rank) => ({
    locale: 'de',
    slug: mark,
    title: mark,
    body: [],
    status: 'draft',
    accent: `#00000${rank}`,
    seo: { description: `HIDDEN-seo-${mark}` },
  }),
  blog: (mark, rank) => ({
    locale: 'de',
    slug: `post-${mark}`,
    title: `HIDDEN-title-${mark}`,
    body: [],
    status: 'draft',
    starts: `2031-01-0${rank}`,
  }),
  team: (mark, rank) => ({ name: mark, role: 'listed', phone: `HIDDEN-phone-${rank}-${mark}`, status: 'draft' }),
}
const COLLECTIONS = ['pages', 'blog', 'team'] as const

describe('what a role may not read stays out of its answers', () => {
  let config: RoleConfig
  let instance: Instance
  const samples = new Map<string, Sample>()
  const sessions: Record<string, Record<string, string>> = { anonymous: {} }

  async function admin(route: string, input: Input = {}) {
    const answer = await run(instance, route, { headers: instance.admin, ...input })
    expect(answer.status, `${route} ${answer.error ?? ''}`).toBeLessThan(300)
    return answer.result
  }

  async function make(name: (typeof COLLECTIONS)[number], mark: string, rank: number, publish: boolean) {
    const { id } = boundaryCast<{ id: string }>(
      await admin(`POST /${name}`, { body: ENTRIES[name](mark, rank) }),
      'host',
    )
    if (publish) {
      const read = await run(instance, `GET /admin/${name}/:id`, { headers: instance.admin, params: { id } })
      await admin(`POST /admin/${name}/:id/transitions/publish`, {
        params: { id },
        query: { locale: 'de', expectedUpdatedAt: versionIn(read) },
      })
    }
    return id
  }

  beforeAll(async () => {
    process.env.KESTREL_PLAYGROUND_FIELD_GRANTS = '1'
    config = await playgroundRoles()
    instance = await bootInstance(config)
    for (const name of COLLECTIONS) {
      const published = [await make(name, `shown-one-${name}`, 2, true), await make(name, `shown-two-${name}`, 1, true)]
      const draft = await make(name, `secret-draft-${name}`, 3, false)
      const trashed = await make(name, `secret-trashed-${name}`, 4, true)
      await admin(`DELETE /${name}/:id`, { params: { id: trashed } })
      samples.set(name, { published, draft, trashed })
    }
    for (const [username, roles] of [
      ['roleless', []],
      ['author', ['author']],
      ['contributor', ['contributor']],
      ['editor', ['editor']],
      ['manager', ['manager']],
    ] as const) {
      await admin('POST /users', { body: { username, password: PASSWORD, roles: [...roles] } })
      sessions[username] = await instance.preset.login(username, PASSWORD)
    }
  }, 60_000)

  afterAll(async () => {
    delete process.env.KESTREL_PLAYGROUND_FIELD_GRANTS
    await instance.stop()
  })

  const hidden = (name: string) =>
    Object.keys(ENTRIES[boundaryCast<(typeof COLLECTIONS)[number]>(name, 'host')]('x', 1)).filter(
      (field) => field !== 'locale' && !config.anonymousFields?.[name]?.includes(field),
    )

  const read = (caller: string, route: string, input: Input = {}) =>
    run(instance, route, { ...input, headers: sessions[caller] ?? {} })

  const items = (result: unknown) => boundaryCast<{ items: Item[] }>(result, 'host').items

  function cut(name: string, found: Item[], answer: unknown) {
    for (const field of hidden(name)) for (const item of found) expect(Object.keys(item), field).not.toContain(field)
    expect(JSON.stringify(answer)).not.toContain('HIDDEN-')
  }

  it('has something to hide in every collection it checks', () => {
    for (const name of COLLECTIONS) expect(hidden(name), name).not.toEqual([])
  })

  it.each(['anonymous', 'roleless', 'author'])(
    'keeps drafts and trashed entries from %s in lists, single reads and page lookups',
    async (caller) => {
      for (const name of COLLECTIONS) {
        const sample = samples.get(name)!
        const granted = [...config.anonymous, ...(config.roles[caller] ?? [])].includes(`${name}.read`)
        for (const query of [{ locale: 'de' }, { locale: 'de', status: 'draft' }, { locale: 'de', q: 'secret' }]) {
          const list = await read(caller, `GET /${name}`, { query })
          if (!granted) expect([401, 403], `${name} ${caller}`).toContain(list.status)
          else
            expect(
              items(list.result)
                .map((item) => item.id)
                .toSorted(),
            ).toEqual(sample.published.toSorted())
        }
        for (const id of [sample.draft, sample.trashed]) {
          const single = await read(caller, `GET /${name}/:id`, { params: { id }, query: { locale: 'de' } })
          expect(single.status, name).toBe(granted ? 404 : caller === 'anonymous' ? 401 : 403)
        }
      }
      for (const [route, path] of [
        ['GET /site/*path', 'secret-draft-pages'],
        ['GET /site/*path', 'secret-trashed-pages'],
        ['GET /routes/blog/*path', 'post-secret-draft-blog'],
        ['GET /routes/blog/*path', 'post-secret-trashed-blog'],
      ] as const) {
        const answer = await read(caller, route, { params: { path }, query: { locale: 'de' } })
        expect(answer.status, `${route} ${path}`).toBe(404)
      }
    },
  )

  it.each(['anonymous', 'roleless', 'contributor'])(
    'cuts the fields %s may not read from lists and single reads, and sorting or filtering by them tells nothing',
    async (caller) => {
      for (const name of COLLECTIONS) {
        const sample = samples.get(name)!
        const routes = caller === 'contributor' ? [`GET /${name}`, `GET /admin/${name}`] : [`GET /${name}`]
        for (const route of routes) {
          const plain = await read(caller, route, { query: { locale: 'de' } })
          expect(plain.status, route).toBe(200)
          const found = items(plain.result)
          expect(found.length).toBeGreaterThanOrEqual(2)
          cut(name, found, plain.result)
          const order = found.map((item) => item.id)
          for (const field of hidden(name)) {
            const probes = [
              { sort: field },
              { sort: `-${field}` },
              { [field]: 'no such value' },
              { [`${field}.contains`]: 'HIDDEN' },
              { q: 'HIDDEN-' },
            ]
            for (const probe of probes) {
              const answer = await read(caller, route, { query: { locale: 'de', ...probe } })
              const label = `${route} ${JSON.stringify(probe)}`
              if (answer.status >= 400) expect([400, 403], label).toContain(answer.status)
              else {
                expect(
                  items(answer.result).map((item) => item.id),
                  label,
                ).toEqual(order)
                cut(name, items(answer.result), answer.result)
              }
            }
          }
        }
        for (const id of sample.published) {
          const single = await read(caller, `GET /${name}/:id`, { params: { id }, query: { locale: 'de' } })
          expect(single.status, name).toBe(200)
          cut(name, [boundaryCast<Item>(single.result, 'host')], single.result)
        }
      }
    },
  )

  it('keeps drafts, trashed entries and hidden fields out of the public data files', async () => {
    const exported = async () => {
      const answer = await read('anonymous', 'GET /_data/:collection/:file', {
        params: { collection: 'team', file: 'de.json' },
      })
      return JSON.stringify(answer.result ?? null, (_, value: unknown) =>
        typeof value === 'object' && value !== null && 'type' in value && value.type === 'Buffer' && 'data' in value
          ? Buffer.from(boundaryCast<number[]>(value.data, 'json')).toString()
          : value instanceof Uint8Array
            ? Buffer.from(value).toString()
            : value,
      )
    }
    let text = await exported()
    for (let attempt = 0; attempt < 100 && !text.includes('shown-two-team'); attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      text = await exported()
    }
    expect(text).toContain('shown-one-team')
    expect(text).toContain('shown-two-team')
    expect(text).not.toContain('secret-')
    expect(text).not.toContain('HIDDEN-')
  }, 30_000)

  it.each(['editor', 'manager'])(
    'leaves the roles, the state and the id of the account of %s as they are',
    async (caller) => {
      const { id } = boundaryCast<{ id: string }>((await read(caller, 'GET /me')).result, 'host')
      const account = async () => {
        const found = boundaryCast<Item>(await admin('GET /users/:id', { params: { id } }), 'host')
        return { id: found.id, roles: found.roles, active: found.active }
      }
      const before = await account()
      const extra = { id: '00000000-0000-4000-8000-000000000000', roles: ['admin'], active: false }
      const changed = `${PASSWORD} changed`
      await read(caller, 'POST /me/confirm-password', { body: { password: PASSWORD, ...extra }, query: extra })
      await read(caller, 'GET /me', { query: extra })
      await read(caller, 'POST /me/password', { body: { currentPassword: PASSWORD, newPassword: changed, ...extra } })
      await read(caller, 'PATCH /users/:id', { params: { id }, body: extra })
      await read(caller, 'PATCH /users/:id', { params: { id }, body: { roles: ['admin'] } })
      await read(caller, 'POST /users/:id/deactivate', { params: { id } })
      await read(caller, 'POST /login', { body: { username: caller, password: changed, ...extra } })
      expect(await account()).toEqual(before)
    },
  )
})
