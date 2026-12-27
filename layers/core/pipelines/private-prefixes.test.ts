import { resolve } from 'node:path'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { configSchema as imagesConfig } from '@michaelthielemann/kestrel-images-default'
import { configSchema as mediaConfig } from '@michaelthielemann/kestrel-media-default'
import { describe, expect, it } from 'vitest'
import { presetModuleConfig } from './config'
import type { ModuleEntry, PresetModuleConfigOptions } from './config'
import { checkPreset } from './index'
import type { Feature } from './index'

const DATA_DIR = '/srv/kestrel/data'
const FILESYSTEM = '@michaelthielemann/kestrel-blobstore-filesystem'
const REPLICATION = '@michaelthielemann/kestrel-replication-sqlite'
const TRANSFER = '@michaelthielemann/kestrel-transfer-default'
const BACKUP = '@michaelthielemann/kestrel-backup-blobstore'

function options(
  extra: Partial<PresetModuleConfigOptions> = {},
  features: Feature[] = ['replication', 'transfer'],
): PresetModuleConfigOptions {
  return {
    dataDir: DATA_DIR,
    blobstore: { use: FILESYSTEM, config: { root: resolve(DATA_DIR, 'blobs') } },
    model: { types: { pages: { kind: 'multi', fields: { title: { type: 'text' } } } } },
    features,
    ...(features.includes('replication') ? { replication: { siteId: 'test-site' } } : {}),
    roles: { roles: { admin: ['*'] }, anonymous: [] },
    bootstrap: { username: 'admin', passwordHash: 'scrypt$00$00' },
    ...extra,
  }
}

function prefixes(modules: readonly ModuleEntry[]): unknown {
  const entry = modules[0]
  const config: unknown = entry === undefined ? undefined : effectiveModuleConfig(entry)
  return typeof config === 'object' && config !== null && 'privatePrefixes' in config
    ? config.privatePrefixes
    : undefined
}

describe('the private prefixes of a filesystem blob store', () => {
  it('are those of the replica and the transfer files', () => {
    expect(prefixes(presetModuleConfig(options()))).toEqual(['replica/', 'transfer/'])
  })

  it('follow the prefixes the project configured', () => {
    const modules = presetModuleConfig(
      options({ overrides: { [REPLICATION]: { prefix: 'database/' }, [TRANSFER]: { prefix: 'exchange/' } } }),
    )
    expect(prefixes(modules)).toEqual(['database/', 'exchange/'])
  })

  it('add to the ones the project named itself', () => {
    const blobstore = { use: FILESYSTEM, config: { root: '/blobs', privatePrefixes: ['backups/', 'replica/'] } }
    expect(prefixes(presetModuleConfig(options({ blobstore })))).toEqual(['backups/', 'replica/', 'transfer/'])
  })

  it('never name the public site or the media files', () => {
    expect(
      prefixes(
        presetModuleConfig(
          options({ overrides: { [REPLICATION]: { prefix: 'site/replica/' }, [TRANSFER]: { prefix: '' } } }),
        ),
      ),
    ).toBeUndefined()
    expect(prefixes(presetModuleConfig(options({ overrides: { [TRANSFER]: { prefix: 'me' } } })))).toEqual(['replica/'])
  })

  it('cannot be switched off by naming none', () => {
    const blobstore = { use: FILESYSTEM, config: { root: '/blobs', privatePrefixes: [] } }
    expect(prefixes(presetModuleConfig(options({ blobstore })))).toEqual(['replica/', 'transfer/'])
    expect(prefixes(presetModuleConfig(options({ overrides: { [FILESYSTEM]: { privatePrefixes: [] } } })))).toEqual([
      'replica/',
      'transfer/',
    ])
  })

  it('are not passed without a replica or transfer files, nor to another blob store', () => {
    const plain = presetModuleConfig(options({}, []))
    expect(plain[0]).toEqual({ use: FILESYSTEM, config: { root: resolve(DATA_DIR, 'blobs') } })
    const s3 = { use: '@michaelthielemann/kestrel-blobstore-s3', config: { bucket: 'b' } }
    expect(presetModuleConfig(options({ blobstore: s3 }))[0]).toEqual(s3)
  })

  it('are reported when a module added by hand keeps its copies outside them', () => {
    const backup = {
      use: BACKUP,
      config: { file: 'data/kestrel.db', source: 'data/snapshot.db', key: 'backups/kestrel.db' },
    }
    const warned = (modules: readonly ModuleEntry[]): string[] =>
      checkPreset({ modules: [...modules, backup], features: ['replication', 'transfer'] })
        .warnings.filter((warning) => warning.code === 'preset/private-prefix-readable')
        .map((warning) => warning.message)
    const [message, ...rest] = warned(presetModuleConfig(options()))
    expect(rest).toEqual([])
    expect(message).toContain('backups/kestrel.db')
    expect(message).toContain('privatePrefixes')
    expect(
      warned(
        presetModuleConfig(
          options({ blobstore: { use: FILESYSTEM, config: { root: '/blobs', privatePrefixes: ['backups/'] } } }),
        ),
      ),
    ).toEqual([])
  })
})

describe('a private prefix that overlaps files others read', () => {
  const MEDIA = '@michaelthielemann/kestrel-media-default'
  const IMAGES = '@michaelthielemann/kestrel-images-default'

  function problems(extra: Partial<PresetModuleConfigOptions>): { code: string; message: string }[] {
    const features: Feature[] = ['replication', 'transfer', 'images']
    const modules = presetModuleConfig(options(extra, features))
    return checkPreset({ modules: [...modules], features }).problems.filter((problem) =>
      problem.code.startsWith('preset/private-prefix'),
    )
  }

  it('is none with the default prefixes', () => {
    expect(problems({})).toEqual([])
  })

  it.each([
    [TRANSFER, 'media-variants/', IMAGES, 'media-variants/'],
    [REPLICATION, 'media/', MEDIA, 'media/'],
    [REPLICATION, 'media/replica/', MEDIA, 'media/'],
  ])('is refused for %s under %s, naming both settings', (use, prefix, other, otherPrefix) => {
    const [problem, ...rest] = problems({ overrides: { [use]: { prefix } } })
    expect(rest).toEqual([])
    expect(problem?.code).toBe('preset/private-prefix-media')
    expect(problem?.message).toContain(`${use} keeps`)
    expect(problem?.message).toContain(`"${prefix}" (its \`prefix\`)`)
    expect(problem?.message).toContain(`"${otherPrefix}" (\`prefix\` of ${other})`)
  })

  it.each([
    [MEDIA, 'replica/media/'],
    [IMAGES, 'replica/variants/'],
  ])('is refused for the files of %s below the replica', (other, prefix) => {
    expect(problems({ overrides: { [other]: { prefix } } }).map((problem) => problem.code)).toEqual([
      'preset/private-prefix-media',
    ])
  })

  it.each([
    ['site/', ['preset/private-prefix-public']],
    ['s', ['preset/private-prefix-public']],
    ['media', ['preset/private-prefix-media', 'preset/private-prefix-media']],
  ])('is refused for %s in the privatePrefixes of the blob store', (prefix, codes) => {
    const found = problems({ blobstore: { use: FILESYSTEM, config: { root: '/blobs', privatePrefixes: [prefix] } } })
    expect(found.map((problem) => problem.code)).toEqual(codes)
    for (const problem of found) expect(problem.message).toContain(`"${prefix}" (its \`privatePrefixes\`)`)
  })

  it('is checked against the default prefixes of the media modules', () => {
    const mediaDefault = mediaConfig.shape.prefix.parse(undefined)
    const variantsDefault = imagesConfig.shape.prefix.parse(undefined)
    const bare = (use: string, prefix: string): string[] =>
      checkPreset({
        modules: [
          { use: MEDIA },
          { use: IMAGES },
          { use, config: { prefix, file: 'data/kestrel.db', siteId: 'test-site' } },
        ],
        features: [],
      })
        .problems.filter((problem) => problem.code === 'preset/private-prefix-media')
        .map((problem) => problem.message)
    expect(bare(REPLICATION, mediaDefault)).toHaveLength(1)
    expect(bare(REPLICATION, variantsDefault)).toHaveLength(1)
  })
})
