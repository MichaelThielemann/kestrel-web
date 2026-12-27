import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { OpsFacts } from '@michaelthielemann/kestrel-upgrade/plugin'
import { cleanupAllFixtures, materializeFixture, materializeProject } from './__fixtures__/materialize'
import { createLayerPlugin } from './plugin'

const MEDIA = '@michaelthielemann/kestrel-media-default'
const REPLICATION = '@michaelthielemann/kestrel-replication-sqlite'

afterEach(() => {
  vi.unstubAllEnvs()
  cleanupAllFixtures()
})

async function factsOf(root: string): Promise<OpsFacts> {
  const facts = await createLayerPlugin().ops?.(root)
  if (facts === undefined) throw new Error('the plugin answers no operations facts')
  return facts
}

function project(files: Record<string, string>): string {
  return materializeProject('kestrel-blob-areas', (dir) => {
    for (const [file, source] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true })
      writeFileSync(join(dir, file), source)
    }
  })
}

const config = (modules: string, before = ''): string =>
  `${before}export default { modules: ${modules}, triggers: [], http: null };\n`

function withPreset(change: (source: string) => string): string {
  const root = materializeFixture('site-3.0')
  const file = join(root, 'kestrel.config.ts')
  const source = readFileSync(file, 'utf8')
  const changed = change(source)
  if (changed === source) throw new Error("the fixture's kestrel.config.ts lost the place this test changes")
  writeFileSync(file, changed)
  return root
}

const option =
  (text: string) =>
  (source: string): string =>
    source.replace('  pipelines: pipelineChanges,\n});', `  pipelines: pipelineChanges,\n  ${text},\n});`)

describe('the areas of the blob store', () => {
  it('come from the modules the preset installs, with the prefixes their configuration ends up with', async () => {
    const root = withPreset(option(`overrides: { "${MEDIA}": { prefix: "uploads/" } }`))
    const { blobAreas, blobAreasProblem } = await factsOf(root)
    expect(blobAreasProblem).toBeUndefined()
    expect(blobAreas).toEqual(
      expect.arrayContaining([
        { prefix: 'uploads/', role: 'originals', module: MEDIA },
        { prefix: 'site/', role: 'delivery', module: '@michaelthielemann/kestrel-delivery-static' },
        { prefix: 'media-variants/', role: 'derived', module: '@michaelthielemann/kestrel-images-default' },
      ]),
    )
  })

  it('need neither a prepared build directory nor the variables of the deployed environment, and write nothing into the project', async () => {
    vi.stubEnv('KESTREL_REPLICA_SITE_ID', '')
    const root = project({
      'kestrel.config.ts': config(
        `[{ use: "${REPLICATION}", config: { file: "site.db", ...envReplication() } }]`,
        'import { envReplication } from "#kestrel/config";\nimport { migrations } from "#kestrel/migrations";\nif (!Array.isArray(migrations)) throw new Error("no list of migrations");\n',
      ),
    })
    const before = readdirSync(root).sort()
    const facts = await factsOf(root)
    expect(facts.blobAreasProblem).toBeUndefined()
    expect(facts.blobAreas).toEqual([{ prefix: 'replica/', role: 'replica', module: REPLICATION }])
    expect(readdirSync(root).sort()).toEqual(before)
  })

  it('are asked of a module of the project that its entry names by file, and not of modules that name none', async () => {
    const root = project({
      'modules/shop.ts':
        'import type { OpsBlobArea } from "@michaelthielemann/kestrel-upgrade/plugin";\nexport const blobAreas = (config: { folder: string }): Omit<OpsBlobArea, "module">[] => [{ prefix: config.folder, role: "invoices" }];\n',
      'kestrel.config.ts': config(
        '[{ use: "./modules/shop.ts", defaults: { from: "project", values: { folder: "invoices/" } } }, { use: "shop-basket" }, { use: "@michaelthielemann/kestrel-links-default" }]',
      ),
    })
    expect(await factsOf(root)).toMatchObject({
      blobAreas: [{ prefix: 'invoices/', role: 'invoices', module: './modules/shop.ts' }],
    })
  })

  it('are asked of a module only the layer depends on, in an install that gives the project its own dependencies alone', async () => {
    const root = project({
      'kestrel.config.ts': config(`[{ use: "${MEDIA}" }, { use: "@michaelthielemann/kestrel-redirects-default" }]`),
    })
    const scope = join(root, 'node_modules/@michaelthielemann')
    for (const name of readdirSync(scope)) if (name !== 'kestrel-web') rmSync(join(scope, name))
    const facts = await factsOf(root)
    expect(facts.blobAreasProblem).toBeUndefined()
    expect(facts.blobAreas).toEqual([
      { prefix: 'media/', role: 'originals', module: MEDIA },
      { prefix: 'redirects.json', role: 'delivery', module: '@michaelthielemann/kestrel-redirects-default' },
    ])
  })

  it('come with a reason that names every module no file is found for, unless the project names its areas', async () => {
    const files = {
      'kestrel.config.ts': config(`[{ use: "${MEDIA}" }, { use: "shop-basket" }, { use: "shop-orders" }]`),
    }
    const facts = await factsOf(project(files))
    expect(facts.blobAreas).toEqual([{ prefix: 'media/', role: 'originals', module: MEDIA }])
    expect(facts.blobAreasProblem).toBe(
      'kestrel.config.ts: neither the project nor the layer finds the module shop-basket or shop-orders, and no entry of blobAreas names it',
    )
    const named =
      'export const blobAreas = [{ prefix: "orders/", role: "stored", module: "shop-orders" }, { prefix: "baskets/", role: "derived", module: "shop-basket" }];\n'
    expect((await factsOf(project({ ...files, 'shared/model.ts': named }))).blobAreasProblem).toBeUndefined()
  })

  it('carry the pattern that tells the files of a module from others whose names begin alike', async () => {
    const versions: unknown = expect.stringContaining('-sha256')
    const { blobAreas = [] } = await factsOf(
      project({
        'kestrel.config.ts': config(
          '[{ use: "@michaelthielemann/kestrel-backup-blobstore", config: { key: "copies/site.db" } }]',
        ),
        'shared/model.ts':
          'export const blobAreas = [{ prefix: "feed", rest: "-[a-z]+\\\\.xml", role: "delivery" }];\n',
      }),
    )
    expect(blobAreas).toEqual([
      {
        prefix: 'copies/site.db',
        rest: versions,
        role: 'derived',
        module: '@michaelthielemann/kestrel-backup-blobstore',
      },
      { prefix: 'feed', rest: '-[a-z]+\\.xml', role: 'delivery', module: 'shared/model.ts' },
    ])
  })

  it('include those kestrel.config.ts and shared/model.ts export in blobAreas', async () => {
    const root = project({
      'kestrel.config.ts': `import { base } from "./shared/model";\n${config('[]')}export const blobAreas = [{ prefix: \`\${base}basket/\`, role: "derived" }];\n`,
      'shared/model.ts':
        'export const base = "shop/";\nexport const blobAreas = [{ prefix: "invoices/", role: "stored", module: "invoices" }];\n',
    })
    expect((await factsOf(root)).blobAreas).toEqual([
      { prefix: 'invoices/', role: 'stored', module: 'invoices' },
      { prefix: 'shop/basket/', role: 'derived', module: 'kestrel.config.ts' },
    ])
  })

  it.each([
    [
      'a configuration that does not load',
      { 'kestrel.config.ts': 'throw new Error("SHOP_BUCKET must be set");\n' },
      'kestrel.config.ts: SHOP_BUCKET must be set',
    ],
    [
      'a configuration without modules',
      { 'kestrel.config.ts': 'export default {};\n' },
      'kestrel.config.ts: the default export lists no modules',
    ],
    [
      'a module that refuses its settings',
      { 'kestrel.config.ts': config(`[{ use: "${MEDIA}", config: { prefix: "" } }]`) },
      `${MEDIA}: `,
    ],
    [
      'a module that does not load',
      {
        'kestrel.config.ts': config('[{ use: "./modules/shop.ts" }]'),
        'modules/shop.ts': 'throw new Error("no shop today");\n',
      },
      './modules/shop.ts: no shop today',
    ],
    [
      'an export that is no list of areas',
      { 'kestrel.config.ts': `${config('[]')}export const blobAreas = ["basket/"];\n` },
      'kestrel.config.ts: blobAreas must be a list of { prefix, role } with a text in each',
    ],
    [
      'an area whose pattern is no text',
      {
        'kestrel.config.ts': `${config('[]')}export const blobAreas = [{ prefix: "feed", rest: 1, role: "derived" }];\n`,
      },
      'kestrel.config.ts: blobAreas must be a list of { prefix, role } with a text in each',
    ],
    [
      'an area over the whole store',
      {
        'kestrel.config.ts': config('[]'),
        'shared/model.ts': 'export const blobAreas = [{ prefix: "", role: "derived" }];\n',
      },
      'shared/model.ts: blobAreas must be a list of { prefix, role } with a text in each',
    ],
  ])('give way to the reason for %s, and the other facts stay', async (_, files, reason) => {
    const facts = await factsOf(project(files))
    expect(facts.blobAreas).toBeUndefined()
    expect(facts.blobAreasProblem?.startsWith(reason), facts.blobAreasProblem).toBe(true)
    expect(facts.blobAreasProblem).not.toContain('\n')
    expect(facts.instanceStateTables).toContain('delivery_publish_status')
  })

  it('are read from a configuration whose pipelines the preset refuses, since a restore needs the places all the same', async () => {
    const root = withPreset((source) =>
      source.replace(
        'const pipelineChanges: PresetPipelineChanges<typeof contentTypes> = {};',
        'const pipelineChanges = { overrides: { noSuchPipeline: ["content.list:pages"] } } as PresetPipelineChanges<typeof contentTypes>;',
      ),
    )
    const facts = await factsOf(root)
    expect(facts.blobAreasProblem).toBeUndefined()
    expect(facts.blobAreas).toContainEqual({ prefix: 'media/', role: 'originals', module: MEDIA })
  })

  it('are not named for a directory without kestrel.config.ts', async () => {
    const facts = await factsOf(project({}))
    expect(facts).not.toHaveProperty('blobAreas')
    expect(facts).not.toHaveProperty('blobAreasProblem')
  })
})
