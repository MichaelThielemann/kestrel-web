import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  detectPackageManager,
  duplicateLocaleProblem,
  parseArgs,
  resolveOptions,
  timeZoneProblem,
  toPackageName,
} from './src/args.mjs'
import { isKnownTimeZone } from '../../layers/core/time-zone.ts'

const NO_ENV = {}

describe('locale spelling', () => {
  it('writes locales in their canonical casing', () => {
    expect(resolveOptions(['--locales', 'de-de,pt-br,zh-hans'], NO_ENV).options.locales).toEqual([
      'de-DE',
      'pt-BR',
      'zh-Hans',
    ])
  })

  it('rejects a tag the canonicalisation refuses', () => {
    expect(resolveOptions(['--locales', 'de-ab-cd-ab'], NO_ENV).errors).not.toEqual([])
  })
})

describe('parseArgs', () => {
  it('reads a positional target and boolean flags', () => {
    const { flags, positional, errors } = parseArgs(['my-site', '--yes', '-f'])
    expect(positional).toEqual(['my-site'])
    expect(flags).toEqual({ yes: true, force: true })
    expect(errors).toEqual([])
  })

  it('reads a value flag in both spellings', () => {
    expect(parseArgs(['--pm', 'npm']).flags).toEqual({ pm: 'npm' })
    expect(parseArgs(['--pm=npm']).flags).toEqual({ pm: 'npm' })
  })

  it('keeps a value that starts with a dash out of the next flag', () => {
    expect(parseArgs(['--admin-password', '--yes']).errors).toEqual(['--admin-password needs a value'])
    expect(parseArgs(['--admin-password=-secret-']).flags).toEqual({ 'admin-password': '-secret-' })
  })

  it('stops flag parsing after --', () => {
    expect(parseArgs(['--', '--yes']).positional).toEqual(['--yes'])
  })

  it('names an unknown option', () => {
    expect(parseArgs(['--nope']).errors).toEqual(['unknown option "--nope"'])
  })
})

describe('resolveOptions', () => {
  it('resolves the target directory against the working directory', () => {
    const { options } = resolveOptions(['my-site'], NO_ENV)
    expect(options.directory).toBe(resolve('my-site'))
    expect(options.name).toBeNull()
  })

  it('orders and filters the feature list', () => {
    const { options, errors } = resolveOptions(['--features', 'revisions,images,references'], NO_ENV)
    expect(options.features).toEqual(['references', 'images', 'revisions'])
    expect(errors).toEqual([])
  })

  it('adds sanitizeSvg whenever delivery is chosen, since delivery publishes every upload', () => {
    expect(resolveOptions(['--features', 'delivery'], NO_ENV).options.features).toEqual(['sanitizeSvg', 'delivery'])
    expect(resolveOptions(['--features', 'images,delivery'], NO_ENV).options.features).toEqual([
      'sanitizeSvg',
      'delivery',
      'images',
    ])
    expect(resolveOptions(['--features', 'images'], NO_ENV).options.features).toEqual(['images'])
  })

  it('refuses an unknown feature, package manager, blobstore and locale', () => {
    const { errors } = resolveOptions(
      ['--features', 'telepathy', '--pm', 'deno', '--blobstore', 'ftp', '--locales', 'de,Deutsch'],
      NO_ENV,
    )
    expect(errors).toEqual([
      '--pm must be one of pnpm, npm, yarn, bun',
      '"Deutsch" is not a locale code such as "de" or "pt-BR"',
      'unknown feature "telepathy"',
      '--blobstore must be one of filesystem, s3',
    ])
  })

  it('refuses the same locale twice', () => {
    expect(resolveOptions(['--locales', 'de,de'], NO_ENV).errors).toEqual(['--locales lists the same locale twice'])
    expect(resolveOptions(['--locales', 'de-DE,de-de'], NO_ENV).errors).toEqual([
      '--locales lists the same locale twice',
    ])
  })

  it('takes a time zone the runtime knows and refuses one it does not', () => {
    expect(resolveOptions(['--time-zone', 'Europe/Berlin'], NO_ENV)).toMatchObject({
      options: { timeZone: 'Europe/Berlin' },
      errors: [],
    })
    expect(resolveOptions(['--time-zone= UTC '], NO_ENV)).toMatchObject({ options: { timeZone: 'UTC' }, errors: [] })
    expect(resolveOptions([], NO_ENV).options.timeZone).toBeNull()
    for (const zone of ['Europe/Berln', 'Berlin', '', '+01:00', '-0100']) {
      expect(resolveOptions([`--time-zone=${zone}`], NO_ENV).errors, zone).toEqual([
        `"${zone}" is not a time zone name (e.g. Europe/Berlin or UTC).`,
      ])
    }
  })

  it.each(['Europe/Berlin', 'UTC', 'Etc/GMT+1', 'Europe/Berln', '+01:00', '-0100', '\u221201:00'])(
    'judges %j as the layer judges the site time zone',
    (zone) => {
      expect(timeZoneProblem(zone) === null).toBe(isKnownTimeZone(zone))
    },
  )

  it('names a locale listed twice in the words of its caller', () => {
    expect(duplicateLocaleProblem(['de', 'en'], '--locales lists')).toBeNull()
    expect(duplicateLocaleProblem([], 'the list names')).toBeNull()
    expect(duplicateLocaleProblem(['de', 'en', 'de'], '--locales lists')).toBe('--locales lists the same locale twice')
    expect(duplicateLocaleProblem(['fr', 'fr'], 'the list names')).toBe('the list names the same locale twice')
    expect(duplicateLocaleProblem(['de-DE', 'de-de'], '--locales lists')).toBe('--locales lists the same locale twice')
  })

  it('takes the password from the environment when no flag gives one', () => {
    expect(resolveOptions([], { KESTREL_ADMIN_PASSWORD: 'from-the-env' }).options.adminPassword).toBe('from-the-env')
    expect(
      resolveOptions(['--admin-password', 'from-the-flag'], { KESTREL_ADMIN_PASSWORD: 'from-the-env' }).options
        .adminPassword,
    ).toBe('from-the-flag')
  })

  it('refuses a username that is not usable', () => {
    expect(resolveOptions(['--admin-user', 'a b'], NO_ENV).errors).toEqual([
      '"a b" is not a usable username (letters, digits, ".", "_" and "-")',
    ])
  })
})

describe('toPackageName', () => {
  it('slugifies a directory name', () => {
    expect(toPackageName('My Site')).toBe('my-site')
    expect(toPackageName('  ...Ötzi!  ')).toBe('tzi')
    expect(toPackageName('---')).toBe('kestrel-site')
  })
})

describe('detectPackageManager', () => {
  it('reads the manager out of the npm user agent', () => {
    expect(detectPackageManager('yarn/4.1.0 npm/? node/v22.13.0 linux x64')).toBe('yarn')
    expect(detectPackageManager('bun/1.1.0')).toBe('bun')
    expect(detectPackageManager('deno/2.0.0')).toBe('pnpm')
    expect(detectPackageManager(undefined)).toBe('pnpm')
  })
})
