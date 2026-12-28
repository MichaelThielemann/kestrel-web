import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { tempDir } from '../../../../test-setup/temp-dir.ts'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset } from './boot-preset'
import { versionIn } from './versioned'

export const PASSWORD = 'correct horse battery'

export interface RoleConfig {
  roles: Record<string, string[]>
  anonymous: string[]
  anonymousFields?: Record<string, string[]>
  fields?: Record<string, Record<string, string[]>>
}

/** The `roles` of the playground's own config, with its publishing and user-manager roles switched on. */
export async function playgroundRoles(): Promise<RoleConfig> {
  process.env.KESTREL_PLAYGROUND_WORKFLOW = '1'
  process.env.KESTREL_PLAYGROUND_USER_MANAGER = '1'
  const { default: config } = await import('../../../../playground/kestrel.config')
  const entry = config.modules.find((module) => module.use === '@michaelthielemann/kestrel-authz-roles')
  if (entry === undefined) throw new Error('the playground config has no authz-roles module')
  return boundaryCast<RoleConfig>(effectiveModuleConfig(entry), 'host')
}

export type Input = NonNullable<Parameters<BootedPreset['call']>[2]>

export interface Instance {
  root: string
  preset: BootedPreset
  admin: Record<string, string>
  stop(): Promise<void>
}

/** A booted playground with every feature and every option that adds a route. */
export async function bootInstance(roles: RoleConfig): Promise<Instance> {
  const root = tempDir('kestrel-web-route-permissions-')
  process.env.KESTREL_APP_ROOT = root
  process.env.KESTREL_BLOCK_SCHEMA = fileURLToPath(
    new URL('../../pipelines/__fixtures__/pages.body.json', import.meta.url),
  )
  const { default: data } = await import('../../../../playground/shared/data')
  const preset = await bootPlaygroundPreset(root, roles, {
    features: ['workflow', 'mfa', 'transfer', 'eventsQueue'],
    migrations: { migrations: [] },
    mfa: { secretKey: '11'.repeat(32), enforce: 'none' },
    search: true,
    data,
    workingCopy: true,
    presence: { inLists: true },
    session: { idleTimeoutSeconds: 900 },
  })
  return {
    root,
    preset,
    admin: await preset.login('admin', ADMIN_PASSWORD),
    async stop() {
      await preset.kestrel.stop()
      rmSync(root, { recursive: true, force: true })
    },
  }
}

/** Runs the pipeline that answers `route` ("METHOD /path" as its trigger names it). */
export function run(instance: Instance, route: string, input: Input = {}) {
  const [method = '', path = ''] = route.split(' ')
  const found = instance.preset.kestrel.triggers.http.find(
    (trigger) => trigger.method === method && `/${trigger.segments.join('/')}` === path,
  )
  if (found === undefined) throw new Error(`no route ${route}`)
  return instance.preset.call(found.pipeline, route, input)
}

async function ok(instance: Instance, route: string, input: Input = {}): Promise<unknown> {
  const answer = await run(instance, route, { headers: instance.admin, ...input })
  if (answer.status >= 300) throw new Error(`seeding ${route} answered ${answer.status} ${answer.error ?? ''}`)
  return answer.result
}

async function idOf(instance: Instance, route: string, input: Input): Promise<string> {
  return boundaryCast<{ id: string }>(await ok(instance, route, input), 'host').id
}

async function firstOf(instance: Instance, route: string, input: Input = {}): Promise<Record<string, unknown>> {
  const result = boundaryCast<{ items: Record<string, unknown>[] }>(await ok(instance, route, input), 'host')
  const item = result.items[0]
  if (item === undefined) throw new Error(`seeding ${route} listed nothing`)
  return item
}

/** The `selection` of a job on one stored file, with the version it is in. */
export async function mediaSelection(instance: Instance, id: string) {
  const read = await run(instance, 'GET /media/:id', { headers: instance.admin, params: { id } })
  return { kind: 'entries', entries: [{ id, updatedAt: Number(versionIn(read)) }] }
}

/** The members of an entry of `name` that a working copy changes. */
export const changeOf = (name: string) =>
  name === 'pages' || name === 'blog' ? { locale: 'de', title: 'Changed' } : { locale: 'de', name: 'Changed' }

async function publishedWithCopy(instance: Instance, name: string, body: Record<string, unknown>): Promise<string> {
  const id = await idOf(instance, `POST /${name}`, {
    body: { ...body, ...(body.slug === undefined ? { name: 'Live' } : { slug: `live-${name}` }) },
  })
  const version = async () =>
    versionIn(await run(instance, `GET /admin/${name}/:id`, { headers: instance.admin, params: { id } }))
  await ok(instance, `POST /admin/${name}/:id/transitions/publish`, {
    params: { id },
    query: { locale: 'de', expectedUpdatedAt: await version() },
  })
  await ok(instance, `PUT /admin/${name}/:id/working-copy`, {
    params: { id },
    query: { expectedUpdatedAt: await version() },
    body: changeOf(name),
  })
  return id
}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpBDwAAAABJRU5ErkJggg==',
  'base64',
)
export const file = { field: 'file', filename: 'dot.png', contentType: 'image/png', data: new Uint8Array(PNG) }

export interface Collection {
  id: string
  entry: string
  revision: string
  /** A published entry with a working copy, for the collections that have a workflow. */
  live?: string
}

export interface Seed {
  target: string
  media: string
  trashedMedia: string
  job: string
  collections: Record<string, Collection>
}

export const CREATE: Record<string, Record<string, unknown>> = {
  pages: { locale: 'de', slug: 'seeded', title: 'Seeded', status: 'draft', body: [] },
  blog: { locale: 'de', slug: 'seeded-blog', title: 'Seeded', status: 'draft', body: [] },
  team: { name: 'Seeded', status: 'draft' },
  departments: { locale: 'de', name: 'Seeded' },
}

/** The entries, accounts and files the routes are called on. */
export async function seed(instance: Instance): Promise<Seed> {
  const collections: Record<string, Collection> = {}
  for (const [name, body] of Object.entries(CREATE)) {
    const id = await idOf(instance, `POST /${name}`, { body })
    const version = versionIn(await run(instance, `GET /admin/${name}/:id`, { headers: instance.admin, params: { id } }))
    const change = name === 'pages' || name === 'blog' ? { title: 'Seeded twice' } : { name: 'Seeded twice' }
    await ok(instance, `PATCH /${name}/:id`, {
      params: { id },
      body: { locale: 'en', ...change, ...(name === 'pages' || name === 'blog' ? { slug: `seeded-en-${name}` } : {}) },
      query: { expectedUpdatedAt: version },
    })
    const gone = await idOf(instance, `POST /${name}`, {
      body: { ...body, ...(body.slug === undefined ? {} : { slug: `gone-${name}` }), ...(name === 'team' ? { name: 'Gone' } : {}) },
    })
    await ok(instance, `DELETE /${name}/:id`, { params: { id: gone } })
    const entry = await firstOf(instance, `GET /admin/${name}/trash`)
    const revision = await firstOf(instance, `GET /admin/${name}/:id/revisions`, { params: { id } })
    const live = name === 'departments' ? undefined : await publishedWithCopy(instance, name, body)
    collections[name] = { id, entry: String(entry.entry ?? entry.id), revision: String(revision.id), live }
  }
  const media = await idOf(instance, 'POST /media', { files: [file] })
  const trashedMedia = await idOf(instance, 'POST /media', { files: [{ ...file, filename: 'gone.png' }] })
  await ok(instance, 'POST /media/trash', { body: { ids: [trashedMedia] } })
  await ok(instance, 'POST /media/folders', { body: { path: 'seeded' } })
  const target = await idOf(instance, 'POST /users', {
    body: { username: 'target', password: PASSWORD, roles: [] },
  })
  const job = await idOf(instance, 'POST /admin/media/bulk/move', {
    body: { requestKey: 'seeded', selection: await mediaSelection(instance, media), body: { folder: '' } },
  })
  return { target, media, trashedMedia, job, collections }
}

const TABLES = [
  'authn_users',
  'bulk_jobs',
  'content_trash',
  'images_framing',
  'images_sizes',
  'media_folders',
  'media_items',
  'mfa_factors',
  'redirects',
  'revisions_entries',
  'revisions_working_copies',
  'settings',
  'transfer_jobs',
  'workflow_schedules',
  ...Object.keys(CREATE),
]

/** The stored rows that a write through any route would change. */
export function stored(instance: Instance): Record<string, string> {
  const db = new DatabaseSync(join(instance.root, 'kestrel.db'), { readOnly: true })
  try {
    return Object.fromEntries(
      TABLES.map((table) => [table, JSON.stringify(db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all())]),
    )
  } finally {
    db.close()
  }
}

/** Waits until the queued work of earlier writes has left the stored rows alone for a moment. */
export async function settled(instance: Instance): Promise<void> {
  let before = JSON.stringify(stored(instance))
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    const now = JSON.stringify(stored(instance))
    if (now === before) return
    before = now
  }
}
