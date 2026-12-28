import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boot, silentLogger } from '@michaelthielemann/kestrel'
import { generateOpenApi } from '@michaelthielemann/kestrel-openapi'
import { definePreset, featureOrder, presetModuleConfig } from '../layers/core/pipelines/index.ts'
import type { Feature } from '../layers/core/pipelines/index.ts'
import { defineFieldTypes } from '../layers/core/field-types.ts'
import { layerBootInput } from '../layers/core/server/utils/boot-input.ts'
import { defineCollectionData } from '../layers/core/collection-data/index.ts'
import { contentModel as playgroundModel } from '../playground/shared/model.ts'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const targetFlagIndex = process.argv.indexOf('--target')
const outFile =
  targetFlagIndex === -1
    ? resolve(repoRoot, 'layers/core/app/types/openapi.generated.ts')
    : resolve(process.argv[targetFlagIndex + 1] ?? '')
const generatorCommand = 'pnpm generate:api-types'

const fieldTypes = defineFieldTypes({
  color: { storage: 'text', schema: { type: 'string', pattern: '^#[0-9a-f]{6}$' }, empty: '#2266cc' },
})

const collectionsUi = { pages: { editor: 'blocks' as const }, blog: { editor: 'blocks' as const } }

const documentFlagIndex = process.argv.indexOf('--document')
const documentFile = documentFlagIndex === -1 ? undefined : resolve(process.argv[documentFlagIndex + 1] ?? '')

const { settings, redirects, pages, blog } = playgroundModel.types
const contentTypes = { settings, redirects, pages, blog }
const contentModel = { ...playgroundModel, types: contentTypes }
const data = defineCollectionData(contentTypes, { blog: { fields: ['title'] } })

const notInPlayground: readonly Feature[] = ['workflow', 'mfa']
const features = featureOrder.filter((feature) => documentFile === undefined || !notInPlayground.includes(feature))

const workDir = mkdtempSync(join(tmpdir(), 'kestrel-openapi-'))

async function main(): Promise<void> {
  try {
    const schemaDir = join(workDir, 'app-root')
    mkdirSync(join(schemaDir, 'schemas'), { recursive: true })
    const bodySchemaPath = join(schemaDir, 'pages.body.json')
    writeFileSync(bodySchemaPath, JSON.stringify({ type: 'array' }))
    process.env.KESTREL_BLOCK_SCHEMA = bodySchemaPath
    process.env.KESTREL_APP_ROOT = schemaDir

    const dataDir = join(workDir, 'data')
    mkdirSync(dataDir, { recursive: true })

    const modules = [
      ...presetModuleConfig({
        search: { labels: { pages: 'Pages', blog: 'Blog' } },
        data,
        dataDir,
        blobstore: { use: '@michaelthielemann/kestrel-blobstore-filesystem', config: { root: join(dataDir, 'blobs') } },
        model: contentModel,
        features,
        collectionsUi,
        fieldTypes,
        replication: { siteId: 'openapi' },
        audit: { retentionDays: 365 },
        migrations: { migrations: [] },
        eventsQueue: {},
        media: { replaceOriginals: true },
        roles: {
          roles: { admin: ['*'] },
          anonymous: ['pages.read', 'blog.read', 'settings.read', 'media.read', 'redirects.read'],
        },
        bootstrap: {
          username: 'admin',
          passwordHash:
            'scrypt$522f4ac87bfe4bcd100ba47a7d2aaec2$dbfc3f2d6cc38a76b21973d7c6f6d310a09506581c665f1f6601fd8fb3fa9bc3959689aea3e389f4d53eb8c7e70791ad4065e308763dd44609904134f0f5ee98',
        },
      }),
    ]

    const EXPORT_DIR = '/var/lib/kestrel/export'
    const preset = definePreset({
      modules,
      features,
      collections: contentTypes,
      fieldTypes,
      data,
      exportDir: EXPORT_DIR,
    })

    const { loadModules } = await import('@michaelthielemann/kestrel')
    const config = { modules, triggers: preset.triggers, http: null }
    const moduleDefinitions = await loadModules(repoRoot, config)
    const kestrel = await boot({
      ...layerBootInput({
        config,
        modules: moduleDefinitions,
        pipelines: preset.pipelines,
        bundledSchemas: { mode: 'none', schemas: {} },
      }),
      logger: silentLogger,
    })
    const doc = generateOpenApi(kestrel, { title: '@michaelthielemann/kestrel-web admin API', version: '0.0.0' })
    await kestrel.stop()

    if (documentFile !== undefined) {
      writeFileSync(documentFile, JSON.stringify(doc))
      return
    }

    const docPath = join(workDir, 'openapi.json')
    writeFileSync(docPath, JSON.stringify(doc, null, 2))

    const generated = execFileSync(
      resolve(repoRoot, 'node_modules/.bin/openapi-typescript'),
      [docPath, '--root-types', '--alphabetize'],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    )

    const header = [
      '// This file is generated. Do not edit by hand.',
      `// Regenerate with \`${generatorCommand}\`.`,
      '',
    ].join('\n')
    const content = header + generated.replace(/^\/\*\*[\s\S]*?\*\/\n/, '')

    const check = process.argv.includes('--check')
    if (check) {
      let current: string | undefined
      try {
        current = readFileSync(outFile, 'utf8')
      } catch {
        current = undefined
      }
      if (current !== content) {
        process.stderr.write(`${outFile} is stale — run \`${generatorCommand}\`.\n`)
        process.exitCode = 1
        return
      }
      return
    }

    writeFileSync(outFile, content)
    process.stderr.write(`wrote ${outFile}\n`)
  } finally {
    rmSync(workDir, { recursive: true, force: true })
  }
}

await main()
