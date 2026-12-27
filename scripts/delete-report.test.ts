import { rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { boot, defineConfig, silentLogger, type Kestrel } from '@michaelthielemann/kestrel'
import { definePreset, presetModuleConfig } from '#kestrel/pipelines'
import type { Feature, PresetStep } from '#kestrel/pipelines'
import { blockSchema } from '../layers/core/block-schema'
import { presetModules } from '#kestrel/modules'
import { versioned } from '../layers/core/server/__fixtures__/versioned'
import type { DeleteRefusal, ReferenceTo } from '../layers/core/app/types/api'
import fieldTypes from '../playground/shared/field-types'
import { contentModel, contentTypes } from '../playground/shared/model'
import { buildDeleteReport } from '../layers/admin/app/utils/collection-ops'
import { tempDir } from '../test-setup/temp-dir.ts'

const PASSWORD_HASH =
  'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98'

const variants = [
  { name: "with the preset's pipelines", guarded: true, trash: false },
  { name: 'with the reference guard overridden away', guarded: false, trash: false },
  { name: 'with a delete that keeps the entry in the trash', guarded: true, trash: true },
  { name: 'with the trash and the reference guard overridden away', guarded: false, trash: true },
]

const blocks = [
  {
    name: 'teaser',
    fields: {
      page: {
        type: 'relation' as const,
        required: false,
        unique: false,
        relation: { collection: 'pages', many: false },
      },
    },
  },
]

describe.each(variants)("a batch built from the server's own referrer answer, $name", (variant) => {
  let appRoot = ''
  let kestrel: Kestrel | undefined
  let base = ''
  let token = ''
  let slugs = 0

  async function request(method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> {
    const target = await versioned(method, path, (read) => request('GET', read))
    const response = await fetch(`${base}${target}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    return { status: response.status, json: text === '' ? {} : JSON.parse(text) }
  }

  async function saved(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
    const answer = await request(method, path, body)
    expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.json)}`).toBe(200)
    return boundaryCast<Record<string, unknown>>(answer.json, 'json')
  }

  const create = async (extra: Record<string, unknown> = {}): Promise<string> => {
    slugs += 1
    return String(
      (
        await saved('POST', '/pages', {
          locale: 'de',
          slug: `entry-${slugs}`,
          title: `Entry ${slugs}`,
          status: 'draft',
          ...extra,
        })
      ).id,
    )
  }
  const teaser = (props: Record<string, string>) => [{ type: 'teaser', props }]
  const assign = (blog: string | null) =>
    saved('PUT', '/settings', { locale: 'de', title: 'Site', navigation: [], mounts: { blog } })

  beforeAll(async () => {
    appRoot = tempDir('kestrel-web-batch-')
    const schemaFile = join(appRoot, 'pages.body.json')
    writeFileSync(schemaFile, JSON.stringify(blockSchema(blocks)))
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = schemaFile
    const features: Feature[] = variant.trash ? ['references', 'trash'] : ['references']
    const modules = presetModuleConfig({
      dataDir: appRoot,
      blobstore: {
        use: '@michaelthielemann/kestrel-blobstore-filesystem',
        config: { root: resolve(appRoot, 'blobs') },
      },
      model: { ...contentModel, types: contentTypes },
      features,
      fieldTypes,
      roles: { roles: { admin: ['*'] }, anonymous: [] },
      bootstrap: { username: 'admin', passwordHash: PASSWORD_HASH },
    })
    const options = { modules, features, collections: contentTypes, fieldTypes }
    let preset = definePreset(options)
    if (!variant.guarded) {
      const shipped = preset.pipelines.find((pipeline) => pipeline.name === 'deletePage')
      if (shipped === undefined) throw new Error('no deletePage')
      const steps = shipped.steps.map((entry) =>
        typeof entry === 'string' || !('atomic' in entry)
          ? entry
          : { atomic: entry.atomic.filter((step) => step !== 'references.guard:pages') },
      )
      preset = definePreset({
        ...options,
        overrides: { deletePage: boundaryCast<PresetStep[]>(steps, 'host') },
        dropGuards: { deletePage: { 'references.guard:pages': 'authz.require:pages.delete' } },
      })
    }
    const config = defineConfig({ modules, triggers: preset.triggers, http: { port: 0, host: '127.0.0.1' } })
    kestrel = await boot({
      config,
      modules: presetModules(config.modules),
      pipelines: preset.pipelines,
      logger: silentLogger,
    })
    const started = await kestrel.start()
    base = `http://127.0.0.1:${started.http?.port ?? 0}`
    token = String((await saved('POST', '/login', { username: 'admin', password: 'change-me' })).token)
    await assign(null)
  }, 60_000)

  afterAll(async () => {
    await kestrel?.stop()
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it('is carried out by the server as announced', async () => {
    const free = await create()
    const parent = await create()
    const child = await create({ parent })
    const linked = await create()
    await create({ body: teaser({ page: linked }) })
    const target = await create()
    const holder = await create({ body: teaser({ page: target }) })
    const mount = await create()
    await assign(mount)
    const ids = [parent, free, linked, target, holder, mount, child]
    const answer = boundaryCast<{
      referrers: Record<string, ReferenceTo[]>
      total: Record<string, number>
      hidden: Record<string, number>
      losingAddress: Record<string, number>
      refusals: Record<string, DeleteRefusal[]>
    }>(await saved('GET', `/admin/references/to/pages?ids=${ids.join(',')}`), 'json')
    const counts = new Map(
      ids.map((id) => [id, { total: answer.total[id], hidden: answer.hidden[id], losing: answer.losingAddress[id] }]),
    )
    const report = buildDeleteReport(
      ids,
      new Map(Object.entries(answer.referrers)),
      true,
      'pages',
      true,
      new Map(Object.entries(answer.refusals)),
      counts,
    )

    expect(report.undecided).toBe(false)
    expect(report.blocked).toEqual([])
    expect([...(report.consent?.entries() ?? [])].sort()).toEqual(
      [
        ...(variant.guarded ? [[linked, { breakReferences: 1 }]] : []),
        [mount, { ...(variant.guarded ? { breakReferences: 1 } : {}), breakAddresses: 0 }],
      ].sort(),
    )
    for (const id of report.order) {
      const agreed = report.consent?.get(id)
      if (agreed !== undefined) expect((await request('DELETE', `/pages/${id}`)).status, id).toBe(409)
      expect(
        (
          await request(
            'DELETE',
            `/pages/${id}?${new URLSearchParams(Object.entries(agreed ?? {}).map(([name, n]) => [name, String(n)])).toString()}`,
          )
        ).status,
        id,
      ).toBe(200)
    }
    await assign(null)
  })
})
