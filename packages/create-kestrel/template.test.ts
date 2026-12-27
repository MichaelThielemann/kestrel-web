import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { featureOrder } from '#kestrel/pipelines'
import { layerBucket } from '../../layers/core/pipelines/ratelimit-buckets'
import { expectedVersions, serialize } from '../../scripts/create-kestrel-versions.mjs'
import { ALL_FEATURES, DEFAULT_FEATURES, normalizeFeatures } from './src/features.mjs'
import { renderTemplate } from './src/render.mjs'
import { occupiedProblem, occupants, projectFiles, readVersions, targetName, writeProject } from './src/scaffold.mjs'
import { tempDir } from '../../test-setup/temp-dir.ts'

const PACKAGE_ROOT = fileURLToPath(new URL('.', import.meta.url))
const TEMPLATE_DIR = fileURLToPath(new URL('./template', import.meta.url))
const ROOT_MANIFEST = fileURLToPath(new URL('../../package.json', import.meta.url))
const ROOT_WORKSPACE = fileURLToPath(new URL('../../pnpm-workspace.yaml', import.meta.url))
const VERSIONS = readVersions(PACKAGE_ROOT)

const BASE = {
  name: 'my-site',
  packageManager: 'pnpm',
  defaultLocale: 'en',
  locales: ['en'],
  timeZone: 'UTC',
  features: [...DEFAULT_FEATURES],
  blobstore: 'filesystem',
  adminUser: 'admin',
  password: 'long-enough-phrase',
}

function files(overrides: Partial<typeof BASE>) {
  return projectFiles({ ...BASE, ...overrides }, VERSIONS, TEMPLATE_DIR)
}

function yamlBlock(source: string, key: string) {
  const lines = source.split('\n')
  const start = lines.indexOf(`${key}:`)
  if (start === -1) return []
  const block: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break
    block.push(line)
  }
  return block
}

function text(map: Map<string, string>, path: string) {
  const content = map.get(path)
  if (content === undefined) throw new Error(`the scaffold has no ${path}`)
  return content
}

describe('the feature list', () => {
  it('is exactly what the preset knows, without ratelimit, which every preset includes', () => {
    expect(ALL_FEATURES).toEqual(featureOrder.filter((feature) => feature !== 'ratelimit'))
  })

  it('preselects the default feature set', () => {
    expect(DEFAULT_FEATURES).toEqual([
      'sanitizeSvg',
      'references',
      'links',
      'delivery',
      'redirects',
      'images',
      'audit',
      'insights',
      'eventsQueue',
      'revisions',
    ])
  })
})

describe('versions.json', () => {
  it('pins what this repository itself uses', () => {
    const manifest = JSON.parse(readFileSync(ROOT_MANIFEST, 'utf8'))
    expect(serialize(VERSIONS)).toBe(serialize(expectedVersions(manifest)))
  })
})

describe('the package manager pin', () => {
  it('is the exact pnpm release this repository itself runs', () => {
    const manifest = JSON.parse(readFileSync(ROOT_MANIFEST, 'utf8'))
    expect(VERSIONS.pnpm).toBe(manifest.packageManager)
    expect(VERSIONS.pnpm).toMatch(/^pnpm@\d+\.\d+\.\d+/)
  })
})

describe('renderTemplate', () => {
  it('substitutes a value and drops a line whose placeholder is null', () => {
    expect(renderTemplate('a=__ONE__\nb=__TWO__\nc', { ONE: '1', TWO: null })).toBe('a=1\nc')
  })

  it('refuses a placeholder the caller does not know', () => {
    expect(() => renderTemplate('__MYSTERY__', {})).toThrow(/unknown placeholder __MYSTERY__/)
  })
})

describe('targetName', () => {
  it('turns a leading underscore into a leading dot', () => {
    expect(targetName('_gitignore')).toBe('.gitignore')
    expect(targetName('shared/model.ts')).toBe('shared/model.ts')
  })
})

describe('projectFiles', () => {
  it('writes the whole starter', () => {
    expect([...files({}).keys()].sort()).toEqual([
      '.env',
      '.env.example',
      '.gitignore',
      'README.md',
      'app/blocks/Hero.vue',
      'app/blocks/Prose.vue',
      'app/blocks/Search.vue',
      'app/components/SiteButton.vue',
      'app/components/SiteField.vue',
      'kestrel.config.ts',
      'nuxt.config.ts',
      'package.json',
      'pnpm-workspace.yaml',
      'shared/collections-ui.ts',
      'shared/model.ts',
      'tsconfig.json',
    ])
  })

  it('labels the starter collection and blocks in English and German', () => {
    const map = files({})
    const ui = text(map, 'shared/collections-ui.ts')
    for (const label of [
      'Page',
      'Pages',
      'New page',
      'Title',
      'Parent page',
      'Address',
      'Status',
      'Share image',
      'Content',
      'SEO',
      'Draft',
      'Finished',
      'Published',
    ]) {
      expect(ui).toMatch(new RegExp(`en: "${label}", de: "[^"]+"`))
    }
    expect(ui).toContain('de: "Übergeordnete Seite"')
    for (const [path, labels] of [
      ['app/blocks/Hero.vue', ['Heading', 'Subheading', 'Call to action', 'Image']],
      ['app/blocks/Prose.vue', ['Text']],
      ['app/blocks/Search.vue', ['Search']],
    ] as const) {
      const block = text(map, path)
      for (const label of labels) expect(block).toMatch(new RegExp(`label: \\{ en: '${label}', de: '[^']+' \\}`))
    }
  })

  const SEARCH_FILES = ['app/blocks/Search.vue', 'app/components/SiteButton.vue', 'app/components/SiteField.vue']

  it('writes the search block and its components only for a site with static delivery, which writes the file it searches', () => {
    const written = (features: string[]) => SEARCH_FILES.map((path) => files({ features }).has(path))
    expect(written(['sanitizeSvg', 'delivery'])).toEqual([true, true, true])
    expect(written(['sanitizeSvg', 'links'])).toEqual([false, false, false])
  })

  it('turns the search on in the preset only for a site with static delivery', () => {
    expect(text(files({ features: ['sanitizeSvg', 'delivery'] }), 'kestrel.config.ts')).toContain('\n  search: true,\n')
    expect(text(files({ features: ['sanitizeSvg', 'links'] }), 'kestrel.config.ts')).not.toContain('search:')
  })

  it.each(SEARCH_FILES)('uses the same %s as the playground', (path) => {
    expect(text(files({}), path)).toBe(readFileSync(new URL(`../../playground/${path}`, import.meta.url), 'utf8'))
  })

  it('describes the search block for the block picker in English and German', () => {
    expect(text(files({}), 'app/blocks/Search.vue').replace(/\s+/g, ' ').replace(/, \}/g, ' }')).toContain(
      "description: { en: 'Search field with a list of hits. Finds published pages and entries of this website.', de: 'Suchfeld mit Trefferliste. Findet veröffentlichte Seiten und Einträge dieser Website.' }",
    )
  })

  it('tells editors what the filter of the search block does and when it appears', () => {
    expect(text(files({}), 'app/blocks/Search.vue').replace(/\s+/g, ' ').replace(/, \}/g, ' }')).toContain(
      "hint: { en: 'Visitors can narrow the hits to pages, blog and so on. Appears only with hits from several collections.', de: 'Besucher können die Treffer auf Seiten, Blog usw. eingrenzen. Erscheint nur bei Treffern aus mehreren Sammlungen.' }",
    )
  })

  it("draws the clear button under forced colours too, in the field's own text colour", () => {
    expect(text(files({}), 'app/components/SiteField.vue')).toMatch(
      /@media \(forced-colors: active\) \{\s+forced-color-adjust: none;\s+color: FieldText;/,
    )
  })

  it("leaves the colour scheme to the site and marks found words in the block's own text colour", () => {
    const block = text(files({}), 'app/blocks/Search.vue')
    expect(block).not.toContain('color-scheme')
    expect(block).not.toContain('--site-fg')
  })

  it("draws the search field's clear button without clipping it, which would leave only the strokes to click", () => {
    const field = text(files({}), 'app/components/SiteField.vue')
    expect(field).toContain('input::-webkit-search-cancel-button')
    expect(field).not.toContain('clip-path: polygon')
  })

  it("marks found words with the system's mark colours under forced colours", () => {
    const block = text(files({}), 'app/blocks/Search.vue')
    expect(block).toMatch(/@media \(forced-colors: active\) \{\s+background: Mark;\s+color: MarkText;/)
  })

  it('limits the starter Prose block to H2 to H4 and a narrow set of formats', () => {
    const block = text(files({}), 'app/blocks/Prose.vue')
    expect(block).toContain('headings: [2, 3, 4],')
    expect(block).toContain("formats: ['bold', 'italic', 'bulletList', 'orderedList', 'link', 'blockquote'],")
  })

  it('marks the links of the starter Prose block by colour and underline', () => {
    expect(text(files({}), 'app/blocks/Prose.vue')).toContain(
      'a { color: var(--color-accent); text-decoration: underline; }',
    )
  })

  it("rings the starter Hero's call to action in the primary colour, visible on the page and not in the button's own text colour", () => {
    const block = text(files({}), 'app/blocks/Hero.vue')
    expect(block).toContain('&__cta:focus-visible {\n    outline: 2px solid var(--color-primary);')
  })

  it("writes the site time zone into the project's nuxt.config.ts", () => {
    expect(text(files({}), 'nuxt.config.ts')).toContain('runtimeConfig: { public: { kestrelTimeZone: "UTC" } },')
    expect(text(files({ timeZone: 'Europe/Berlin' }), 'nuxt.config.ts')).toContain(
      'runtimeConfig: { public: { kestrelTimeZone: "Europe/Berlin" } },',
    )
  })

  it('leaves no placeholder behind in any combination', () => {
    for (const overrides of [
      {},
      { features: [], locales: ['de'], defaultLocale: 'de', blobstore: 's3' },
      { features: [...ALL_FEATURES], locales: ['de', 'en', 'fr'], defaultLocale: 'de' },
      { features: ['migrations'], packageManager: 'npm' },
      { timeZone: 'America/Argentina/Buenos_Aires' },
    ]) {
      for (const [path, content] of files(overrides)) {
        expect(`${path}: ${content}`).not.toMatch(/__[A-Z0-9_]+__/)
      }
    }
  })

  it('pins the layer and the engine to what this repository uses', () => {
    const manifest = JSON.parse(text(files({}), 'package.json'))
    expect(manifest.dependencies['@michaelthielemann/kestrel-web']).toBe(VERSIONS.kestrelWeb)
    expect(manifest.dependencies['@michaelthielemann/kestrel']).toBe(VERSIONS.kestrel)
    expect(manifest.name).toBe('my-site')
  })

  it("carries this repository's overrides of third-party packages outside its lint tooling and its audit exceptions into pnpm-workspace.yaml", () => {
    const root = readFileSync(ROOT_WORKSPACE, 'utf8')
    const scaffolded = text(files({}), 'pnpm-workspace.yaml')
    const notScaffolded = ["'@michaelthielemann/", "'@nuxt/eslint-config>"]
    const thirdParty = yamlBlock(root, 'overrides').filter(
      (line) => !notScaffolded.some((prefix) => line.trimStart().startsWith(prefix)),
    )
    expect(thirdParty).not.toEqual([])
    expect(yamlBlock(scaffolded, 'overrides')).toEqual(thirdParty)
    expect(yamlBlock(scaffolded, 'auditConfig')).toEqual(yamlBlock(root, 'auditConfig'))
    expect(yamlBlock(scaffolded, 'allowBuilds')).toEqual(yamlBlock(root, 'allowBuilds'))
  })

  it("asks pnpm for a release age, a trust policy and no exotic subdependencies, and keeps the project's own packages out of the age check", () => {
    const root = readFileSync(ROOT_WORKSPACE, 'utf8')
    const scaffolded = text(files({}), 'pnpm-workspace.yaml')
    for (const key of ['minimumReleaseAge', 'trustPolicy', 'trustPolicyIgnoreAfter', 'blockExoticSubdeps']) {
      const pattern = new RegExp(`^${key}: .+$`, 'm')
      expect(scaffolded.match(pattern)?.[0], key).toBeDefined()
      expect(scaffolded.match(pattern)?.[0], key).toBe(root.match(pattern)?.[0])
    }
    expect(scaffolded).toMatch(/^minimumReleaseAge: [1-9]\d*$/m)
    expect(scaffolded).toMatch(/^trustPolicy: no-downgrade$/m)
    expect(scaffolded).toMatch(/^blockExoticSubdeps: true$/m)
    expect(yamlBlock(scaffolded, 'minimumReleaseAgeExclude')).toEqual(["  - '@michaelthielemann/*'"])
  })

  it('pins the package manager only for a project scaffolded with pnpm', () => {
    expect(VERSIONS.pnpm).toBeDefined()
    expect(JSON.parse(text(files({ packageManager: 'pnpm' }), 'package.json')).packageManager).toBe(VERSIONS.pnpm)
    for (const packageManager of ['npm', 'yarn', 'bun'] as const) {
      expect(JSON.parse(text(files({ packageManager }), 'package.json')), packageManager).not.toHaveProperty(
        'packageManager',
      )
    }
  })

  it('adds the kestrel CLI as a dev dependency with a check script, on the Node version the CLI needs', () => {
    const manifest = JSON.parse(text(files({}), 'package.json'))
    expect(manifest.devDependencies['@michaelthielemann/kestrel-cli']).toBe(VERSIONS.kestrelCli)
    expect(VERSIONS.kestrelCli).toBe(VERSIONS.kestrel)
    expect(manifest.dependencies['@michaelthielemann/kestrel-cli']).toBeUndefined()
    expect(manifest.scripts.check).toBe('kestrel check')
    expect(manifest.scripts.build).toBe('kestrel check && nuxt build')
    expect(manifest.engines.node).toBe('>=22.18.0')
    expect(text(files({ packageManager: 'npm' }), 'README.md')).toContain('npm run check')
  })

  it('builds on the same checks the README names, with the prefix of the chosen package manager', () => {
    const prefixes = { pnpm: 'pnpm', npm: 'npm run', yarn: 'yarn', bun: 'bun run' } as const
    for (const [packageManager, prefix] of Object.entries(prefixes) as [keyof typeof prefixes, string][]) {
      const readme = text(files({ packageManager }), 'README.md')
      const section = readme.slice(readme.indexOf('## Before you commit'), readme.indexOf('## Where to change what'))
      expect(section, packageManager).toContain(`${prefix} check\n`)
      expect(section, packageManager).toContain(`${prefix} typecheck\n`)
    }
  })

  it('links the accessibility section of the consuming guide from the README', () => {
    expect(text(files({}), 'README.md')).toContain('consuming-kestrel-web.md#accessibility')
  })

  it('links the shipped docs of the installed layer in the README, never the main branch', () => {
    for (const packageManager of ['pnpm', 'npm', 'yarn', 'bun'] as const) {
      const readme = text(files({ packageManager }), 'README.md')
      expect(readme, packageManager).not.toContain('blob/main/docs')
      expect(readme, packageManager).toContain(
        'node_modules/@michaelthielemann/kestrel-web/docs/consuming-kestrel-web.md',
      )
    }
  })

  it('tells in the README that the site answers 404 until a page with the slug home is published', () => {
    const readme = text(files({}), 'README.md')
    expect(readme).toContain('answers `404 Page not found` until you create and publish a page with the slug `home`')
  })

  it('adds the three insights packages only with the insights feature', () => {
    const withInsights = JSON.parse(text(files({}), 'package.json')).dependencies
    expect(Object.keys(withInsights)).toContain('@michaelthielemann/kestrel-insights')
    expect(Object.keys(withInsights)).toContain('@vue-flow/core')
    expect(Object.keys(withInsights)).toContain('@dagrejs/dagre')

    const without = JSON.parse(text(files({ features: ['references'] }), 'package.json')).dependencies
    expect(Object.keys(without)).not.toContain('@michaelthielemann/kestrel-insights')
    expect(Object.keys(without)).not.toContain('@vue-flow/core')
    expect(Object.keys(without)).not.toContain('@dagrejs/dagre')
  })

  it('puts the chosen locales and features into the model', () => {
    const model = text(
      files({ defaultLocale: 'de', locales: ['de', 'en'], features: ['images', 'audit'] }),
      'shared/model.ts',
    )
    expect(model).toContain('export const locales = ["de", "en"] as const;')
    expect(model).toContain('export const defaultLocale = "de";')
    expect(model).toContain('export const features = ["images", "audit"] as const satisfies readonly Feature[];')
  })

  it('orders the locales with the default one first', () => {
    const model = text(files({ defaultLocale: 'en', locales: ['de', 'en', 'fr'] }), 'shared/model.ts')
    expect(model).toContain('export const locales = ["en", "de", "fr"] as const;')
  })

  it("types the model with the layer's types instead of copies of its own", () => {
    const model = text(files({}), 'shared/model.ts')
    expect(model).toContain(
      'import type { ContentModelType, Feature, UntranslatedPagesPolicy } from "#kestrel/pipelines";',
    )
    expect(model).toContain('} satisfies Record<string, ContentModelType>;')
    for (const copy of [
      'NavigationItem',
      'NavigationLink',
      'ContentField',
      'interface ContentType',
      'type UntranslatedPagesPolicy',
    ])
      expect(model).not.toContain(copy)
  })

  it('leaves homeSlug to presetModuleConfig(), from which definePreset() takes it', () => {
    const config = text(files({}), 'kestrel.config.ts')
    expect(config).toMatch(/presetModuleConfig\(\{[\s\S]*\n {2}homeSlug,\n/)
    expect(config).toMatch(
      /definePreset\(\{ modules, features, collections: contentTypes, collectionsUi, \.\.\.pipelineChanges \}\)/,
    )
  })

  it('lets the editor role read, save and manage pages, and leaves deleting pages and their translations to admin', () => {
    const config = text(files({}), 'kestrel.config.ts')
    const editor = /editor: (\[[^\]]*\])/.exec(config)?.[1]
    expect(editor).toBeDefined()
    const grants: unknown = JSON.parse(editor ?? '[]')
    expect(grants).toEqual(expect.arrayContaining(['pages.read', 'pages.write', 'pages.manage']))
    expect(grants).not.toContain('pages.*')
    expect(grants).not.toContain('pages.delete')
    expect(config).toMatch(/admin: \["\*"\]/)
  })

  it('gives the editor role pages.publish only with the workflow feature, which makes publishing a permission of its own', () => {
    const grantsOf = (features: string[]): unknown =>
      JSON.parse(/editor: (\[[^\]]*\])/.exec(text(files({ features }), 'kestrel.config.ts'))?.[1] ?? '[]')
    expect(grantsOf(['workflow'])).toEqual(
      expect.arrayContaining(['pages.read', 'pages.write', 'pages.manage', 'pages.publish']),
    )
    expect(grantsOf(['images'])).not.toContain('pages.publish')
  })

  it('keeps the redirects collection only with the redirects feature', () => {
    expect(text(files({}), 'shared/model.ts')).toContain(
      'redirects: { kind: "single", fields: { rules: { type: "json" } } },',
    )
    expect(text(files({ features: ['images'] }), 'shared/model.ts')).not.toContain('redirects:')
  })

  it('passes the scanned migrations to the preset only with the migrations feature', () => {
    const wired = text(files({ features: ['migrations'] }), 'kestrel.config.ts')
    expect(wired).toContain('import { migrations } from "#kestrel/migrations";')
    expect(wired).toContain('migrations: { migrations },')
    expect(wired).not.toContain('migrations: []')
    const without = text(files({}), 'kestrel.config.ts')
    expect(without).not.toContain('#kestrel/migrations')
    expect(without).not.toContain('migrations:')
  })

  it('keeps audit entries for 90 days with the audit feature', () => {
    expect(text(files({ features: ['audit'] }), 'kestrel.config.ts')).toContain('audit: { retentionDays: 90 },')
    expect(text(files({ features: ['images'] }), 'kestrel.config.ts')).not.toContain('audit:')
  })

  it('accepts ratelimit as a requested feature without listing it, since every preset limits sign-ins', () => {
    expect(ALL_FEATURES).not.toContain('ratelimit')
    expect(normalizeFeatures(['ratelimit', 'mfa'])).toEqual({ features: ['mfa'], unknown: [] })
  })

  it('offers import and export as a feature that is not preselected and brings the event queue it runs in', () => {
    expect(DEFAULT_FEATURES).not.toContain('transfer')
    expect(normalizeFeatures(['transfer'])).toEqual({ features: ['eventsQueue', 'transfer'], unknown: [] })
    expect(text(files({ features: normalizeFeatures(['transfer']).features }), 'shared/model.ts')).toMatch(
      /"eventsQueue",\s*"transfer"/,
    )
  })

  it('offers the second factor as a feature that is not preselected', () => {
    expect(ALL_FEATURES).toContain('mfa')
    expect(DEFAULT_FEATURES).not.toContain('mfa')
  })

  it('with the mfa feature, writes a fresh second-factor key to .env, which the preset reads', () => {
    const withMfa = files({ features: ['mfa'] })
    const env = text(withMfa, '.env')
    expect(env).toMatch(/^KESTREL_MFA_KEY=[0-9a-f]{64}$/m)
    expect(text(files({ features: ['mfa'] }), '.env')).not.toBe(env)
    expect(text(withMfa, '.env.example')).toContain('KESTREL_MFA_KEY=\n')
    const without = files({})
    expect(text(without, '.env')).not.toContain('KESTREL_MFA_KEY')
    expect(text(without, '.env.example')).not.toContain('KESTREL_MFA_KEY')
  })

  it('writes a fresh device-cookie key to .env for every feature list, which the preset reads', () => {
    const withLimits = files({ features: ['sanitizeSvg'] })
    const env = text(withLimits, '.env')
    expect(env).toMatch(/^KESTREL_DEVICE_KEY=[0-9a-f]{64}$/m)
    expect(text(files({ features: ['sanitizeSvg'] }), '.env')).not.toBe(env)
    expect(text(withLimits, '.env.example')).toContain('KESTREL_DEVICE_KEY=\n')
    expect(text(files({ features: [] }), '.env')).toMatch(/^KESTREL_DEVICE_KEY=[0-9a-f]{64}$/m)
  })

  it('lists the admin allowlist as a commented line in .env and .env.example', () => {
    for (const overrides of [{}, { features: ['mfa'] }, { blobstore: 's3' as const }]) {
      const map = files(overrides)
      expect(text(map, '.env')).toMatch(/^# NUXT_KESTREL_ACCESS_ADMIN=$/m)
      expect(text(map, '.env.example')).toMatch(/^# NUXT_KESTREL_ACCESS_ADMIN=$/m)
      expect(text(map, '.env')).not.toMatch(/^NUXT_KESTREL_ACCESS_ADMIN=/m)
    }
  })

  it('lists the proxy settings only as commented lines in .env.example and leaves them out of .env', () => {
    const names = [
      'NUXT_KESTREL_ACCESS_TRUST_PROXY',
      'NUXT_KESTREL_ACCESS_PROXY_HOPS',
      'NUXT_KESTREL_ACCESS_TRUSTED_PROXIES',
    ]
    for (const overrides of [{}, { features: ['mfa'] }, { blobstore: 's3' as const }]) {
      const map = files(overrides)
      const example = text(map, '.env.example').split('\n')
      for (const name of names) {
        expect(
          example.filter((line) => line.includes(name)),
          name,
        ).toEqual([expect.stringMatching(new RegExp(`^# ${name}=\\S+$`))])
        expect(text(map, '.env'), name).not.toContain(name)
      }
    }
  })

  it('names the bootstrap admin and reads its hash from the environment', () => {
    const config = text(files({ adminUser: 'ops' }), 'kestrel.config.ts')
    expect(config).toContain('bootstrap: { username: "ops", passwordHash: adminPasswordHash() },')
    expect(config).toContain('blobstore: envBlobstore(dataDir),')
  })

  it('writes the scrypt2 hash to .env and never the password itself', () => {
    const map = files({ password: 's3cret-passphrase', blobstore: 's3' })
    expect(text(map, '.env')).toMatch(
      /^KESTREL_ADMIN_PASSWORD_HASH=scrypt2\$16384\$8\$5\$[0-9a-f]{32}\$[0-9a-f]{128}$/m,
    )
    for (const [path, content] of map) {
      expect(`${path}: ${content}`).not.toContain('s3cret-passphrase')
    }
  })

  it('writes S3 placeholders but no credentials, and only for the s3 blobstore', () => {
    const s3 = text(files({ blobstore: 's3' }), '.env.example')
    expect(s3).toContain('KESTREL_BLOBSTORE=s3')
    expect(s3).toContain('KESTREL_S3_BUCKET=your-bucket')
    expect(s3).toContain('KESTREL_S3_ACCESS_KEY_ID=\n')
    expect(s3).toContain('KESTREL_S3_SECRET_ACCESS_KEY=\n')

    const filesystem = text(files({}), '.env.example')
    expect(filesystem).toContain('KESTREL_BLOBSTORE=filesystem')
    expect(filesystem).not.toContain('KESTREL_S3_')
  })

  it('reads the robots.txt policy from KESTREL_ROBOTS_POLICY, which .env.example lists and .env leaves unset', () => {
    const map = files({})
    expect(text(map, 'kestrel.config.ts')).toContain('robots: envRobots(),')
    expect(text(map, 'kestrel.config.ts')).toContain(
      'import { adminPasswordHash, envBlobstore, envRobots, kestrelDataDir } from "#kestrel/config";',
    )
    expect(text(map, '.env.example')).toContain('KESTREL_ROBOTS_POLICY=\n')
    expect(text(map, '.env')).not.toContain('KESTREL_ROBOTS_POLICY')
  })

  it('names the replica of each environment through KESTREL_REPLICA_SITE_ID, empty in .env.example and set in .env, only with the replication feature', () => {
    const map = files({ features: [...DEFAULT_FEATURES, 'replication'] })
    expect(text(map, 'kestrel.config.ts')).toContain('replication: envReplication(),')
    expect(text(map, 'kestrel.config.ts')).toContain(
      'import { adminPasswordHash, envBlobstore, envReplication, envRobots, kestrelDataDir } from "#kestrel/config";',
    )
    expect(text(map, '.env.example')).toContain('KESTREL_REPLICA_SITE_ID=\n')
    expect(text(map, '.env')).toMatch(/^KESTREL_REPLICA_SITE_ID=my-site-local$/m)
    const without = files({})
    expect(text(without, 'kestrel.config.ts')).not.toContain('envReplication')
    expect(text(without, 'kestrel.config.ts')).not.toContain('replication:')
    expect(text(without, '.env.example')).not.toContain('KESTREL_REPLICA_SITE_ID')
    expect(text(without, '.env')).not.toContain('KESTREL_REPLICA_SITE_ID')
  })

  it('leaves the password hash out of .env.example', () => {
    expect(text(files({}), '.env.example')).toContain('KESTREL_ADMIN_PASSWORD_HASH=\n')
    expect(text(files({}), '.env.example')).not.toMatch(/scrypt2?\$/)
  })

  it('names only the installed kestrel command in the README, never an unscoped npx that could fetch a foreign package', () => {
    const expected = {
      pnpm: 'pnpm exec kestrel',
      npm: 'npm exec --no -- kestrel',
      yarn: 'yarn kestrel',
      bun: 'bun run kestrel',
    } as const
    for (const packageManager of ['pnpm', 'npm', 'yarn', 'bun'] as const) {
      const readme = text(files({ packageManager }), 'README.md')
      expect(readme, packageManager).not.toMatch(/\b(?:npx|bunx|dlx)\s+(?:-y\s+|--yes\s+)?kestrel\b/)
      expect(readme, packageManager).toContain(`${expected[packageManager]} explain`)
    }
  })

  it('writes the commands of the chosen package manager into the README', () => {
    expect(text(files({ packageManager: 'npm' }), 'README.md')).toContain('npm run dev')
    expect(text(files({ packageManager: 'yarn' }), 'README.md')).toContain('yarn dev')
    expect(text(files({}), 'README.md')).toContain('pnpm install')
  })

  it('names no pnpm command in the README of a project scaffolded with another package manager', () => {
    for (const packageManager of ['npm', 'yarn', 'bun'] as const)
      expect(text(files({ packageManager }), 'README.md'), packageManager).not.toContain('pnpm')
  })
})

describe('occupants', () => {
  const roots: string[] = []

  afterAll(() => {
    for (const root of roots) rmSync(root, { recursive: true, force: true })
  })

  function temporaryDirectory() {
    const root = tempDir('kestrel-create-unit-')
    roots.push(root)
    return root
  }

  it('is empty for a missing or empty directory and for one that only holds a git repository', () => {
    const root = temporaryDirectory()
    expect(occupants(join(root, 'absent'))).toEqual([])
    expect(occupants(root)).toEqual([])
    mkdirSync(join(root, '.git'))
    expect(occupants(root)).toEqual([])
  })

  it('names what stands in the way', () => {
    const root = temporaryDirectory()
    writeFileSync(join(root, 'package.json'), '{}')
    writeFileSync(join(root, '.env'), '')
    expect(occupants(root).sort()).toEqual(['.env', 'package.json'])
  })

  it.skipIf(process.platform === 'win32')(
    'writes .env readable by its owner only and leaves the other files at the default mode',
    () => {
      const target = join(temporaryDirectory(), 'site')
      writeProject(target, files({}))
      expect(statSync(join(target, '.env')).mode & 0o777).toBe(0o600)
      const reference = join(target, 'reference')
      writeFileSync(reference, '')
      expect(statSync(join(target, '.env.example')).mode & 0o777).toBe(statSync(reference).mode & 0o777)
    },
  )

  it.skipIf(process.platform === 'win32')('narrows an existing .env that it overwrites to owner-only', () => {
    const target = join(temporaryDirectory(), 'site')
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, '.env'), 'OLD=1\n')
    chmodSync(join(target, '.env'), 0o644)
    writeProject(target, files({}))
    expect(statSync(join(target, '.env')).mode & 0o777).toBe(0o600)
    expect(readFileSync(join(target, '.env'), 'utf8')).not.toContain('OLD=1')
  })

  it.skipIf(process.platform === 'win32')('never lets a handle opened on the old .env read the new secrets', () => {
    const target = join(temporaryDirectory(), 'site')
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, '.env'), 'OLD=1\n')
    chmodSync(join(target, '.env'), 0o644)
    const handle = openSync(join(target, '.env'), 'r')
    try {
      writeProject(target, files({}))
      const buffer = Buffer.alloc(4096)
      const length = readSync(handle, buffer, 0, buffer.length, 0)
      expect(buffer.subarray(0, length).toString('utf8')).toBe('OLD=1\n')
    } finally {
      closeSync(handle)
    }
    expect(readFileSync(join(target, '.env'), 'utf8')).toContain('KESTREL_DEVICE_KEY=')
  })

  it('says why an occupied directory stops the scaffold and says nothing about a free one', () => {
    const root = temporaryDirectory()
    const target = join(root, 'site')
    expect(occupiedProblem(target, root)).toBeNull()
    mkdirSync(target)
    for (const name of ['a.txt', 'b.txt', 'c.txt', 'd.txt']) writeFileSync(join(target, name), '')
    expect(occupiedProblem(target, root)).toBe(
      'site is not empty (a.txt, b.txt, c.txt) — pass --force to scaffold into it anyway',
    )
    expect(occupiedProblem(target, target)).toBe(
      'the current directory is not empty (a.txt, b.txt, c.txt) — pass --force to scaffold into it anyway',
    )
  })

  it('names a file in place of the directory, and that even --force does not scaffold into it', () => {
    const root = temporaryDirectory()
    writeFileSync(join(root, 'site'), '')
    expect(occupiedProblem(join(root, 'site'), root)).toBe('site is a file, not a directory')
    expect(occupiedProblem(join(root, 'site'), root, { force: true })).toBe('site is a file, not a directory')
    expect(occupiedProblem(join(root, 'site', 'inner'), root)).toBe(
      'site/inner cannot be created: a part of its path is a file',
    )
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('names a directory it cannot read', () => {
    const root = temporaryDirectory()
    const locked = join(root, 'locked')
    mkdirSync(locked)
    chmodSync(locked, 0o000)
    try {
      expect(occupiedProblem(locked, root, { force: true })).toBe('locked cannot be read (EACCES)')
    } finally {
      chmodSync(locked, 0o755)
    }
  })

  it('lets --force scaffold into a directory that is not empty', () => {
    const root = temporaryDirectory()
    writeFileSync(join(root, 'package.json'), '{}')
    expect(occupiedProblem(root, root, { force: true })).toBeNull()
    expect(occupiedProblem(root, root, { remedy: 'choose another directory' })).toBe(
      'the current directory is not empty (package.json) — choose another directory',
    )
  })

  it('stops before the first question when the target directory from the command line is occupied', () => {
    const root = temporaryDirectory()
    writeFileSync(join(root, 'package.json'), '{}')
    const run = spawnSync(process.execPath, [join(PACKAGE_ROOT, 'index.mjs'), root], {
      cwd: root,
      encoding: 'utf8',
      input: '',
      timeout: 30_000,
    })
    expect(run.signal).toBeNull()
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('is not empty (package.json)')
    expect(run.stdout).not.toContain('Package name')
  })

  it('asks its questions in an occupied directory with --force', () => {
    const root = temporaryDirectory()
    writeFileSync(join(root, 'package.json'), '{}')
    const run = spawnSync(process.execPath, [join(PACKAGE_ROOT, 'index.mjs'), root, '--force'], {
      cwd: root,
      encoding: 'utf8',
      input: '',
      timeout: 30_000,
    })
    expect(run.signal).toBeNull()
    expect(run.stdout).toContain('Package name')
    expect(run.stderr).not.toContain('is not empty')
  })

  it('sees every file writeProject wrote', () => {
    const root = temporaryDirectory()
    const target = join(root, 'site')
    writeProject(target, files({}))
    expect(occupants(target)).toContain('kestrel.config.ts')
    expect(readFileSync(join(target, 'shared/model.ts'), 'utf8')).toContain('export const features =')
  })
})

describe('the command line help', () => {
  const help = spawnSync(process.execPath, [join(PACKAGE_ROOT, 'index.mjs'), '--help'], { encoding: 'utf8' }).stdout

  it('warns that a password argument is visible in the process list and recommends the environment variable', () => {
    const entry = help.split('\n').findIndex((line) => line.includes('--admin-password'))
    const section = help
      .split('\n')
      .slice(entry, entry + 4)
      .join(' ')
    expect(section).toMatch(/process list/i)
    expect(section).toContain('KESTREL_ADMIN_PASSWORD')
  })

  it('says the package manager pin and the supply-chain settings belong to pnpm', () => {
    expect(help).toMatch(/--pm[^\n]*\n[^\n]*pnpm/)
  })
})

describe('the README', () => {
  const readme = readFileSync(join(PACKAGE_ROOT, 'README.md'), 'utf8')

  it('recommends the environment variable over the password flag and names the process list', () => {
    expect(readme).toMatch(/process list/i)
    expect(readme).toMatch(/KESTREL_ADMIN_PASSWORD.{0,200}instead|instead.{0,200}KESTREL_ADMIN_PASSWORD/is)
  })

  it('documents the owner-only .env and the pnpm-only settings', () => {
    expect(readme).toMatch(/\.env[^.]{0,80}(owner|0600)/i)
    expect(readme).toContain('minimumReleaseAge')
    expect(readme).toContain('packageManager')
  })

  it('lists the preselected features as the ones the prompt preselects, and the others as switchable', () => {
    const names = (text: string): string[] => [...text.matchAll(/`([a-zA-Z]+)`/g)].map((match) => match[1] ?? '')
    const paragraph = readme.slice(
      readme.indexOf('Preselected features:'),
      readme.indexOf('The feature list recommends'),
    )
    const [preselected = '', switchable = ''] = paragraph.split('The rest of what the preset knows can be switched on:')
    expect([...names(preselected)].sort()).toEqual([...DEFAULT_FEATURES].sort())
    expect([...names(switchable)].sort()).toEqual(
      ALL_FEATURES.filter((feature) => !DEFAULT_FEATURES.includes(feature)).sort(),
    )
  })

  it('states the sign-in limit per address the layer applies', () => {
    const bucket = layerBucket('login', 'username')
    const sentence = readme.slice(readme.indexOf('Every project limits sign-in requests'))
    expect(bucket).toMatchObject({ limit: 20, windowSeconds: 60 })
    expect(sentence).toContain(`${String(bucket?.limit)} per minute`)
  })

  it("names every supply-chain key the template sets, including the trust check's age limit", () => {
    const section = readme.slice(readme.indexOf('## Supply-chain settings'))
    for (const key of [
      'minimumReleaseAge',
      'minimumReleaseAgeExclude',
      'trustPolicy',
      'trustPolicyIgnoreAfter',
      'blockExoticSubdeps',
    ]) {
      expect(section, key).toContain(key)
    }
  })
})
