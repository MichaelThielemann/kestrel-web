import { describe, expect, it } from 'vitest'
import type { ModuleLike, StepOwnerLookup } from './modules'
import { maxUploadPixels, minPasswordLength, uploadLimits } from './limits'

const mediaSchema: ModuleLike['configSchema'] = {
  safeParse: (value) => {
    const raw = (typeof value === 'object' && value !== null ? value : {}) as { maxBytes?: unknown }
    return { success: true, data: { maxBytes: 5242880, ...raw } }
  },
}

const media = (configSchema?: ModuleLike['configSchema']): ModuleLike => ({
  name: 'media/default',
  ...(configSchema ? { configSchema } : {}),
})

const sanitize: ModuleLike = { name: 'sanitize/svg' }

const kestrelFor = (owner: string | undefined): StepOwnerLookup => ({ steps: { owner: () => owner } })

describe('uploadLimits', () => {
  it('derives maxUploadBytes and maxBodyBytes from the module registering media.upload', () => {
    expect(
      uploadLimits(kestrelFor('media/default'), { '@michaelthielemann/kestrel-media-default': media(mediaSchema) }, [
        { use: '@michaelthielemann/kestrel-media-default', config: { maxBytes: 5242880 } },
      ]),
    ).toEqual({
      maxUploadBytes: 5242880,
      maxBodyBytes: 5242880 + 1024 * 1024,
    })
  })

  it('works for any package name as long as the module registers the step', () => {
    expect(
      uploadLimits(kestrelFor('media/default'), { '@acme/cms-media-store': media(mediaSchema) }, [
        { use: '@acme/cms-media-store', config: { maxBytes: 128 } },
      ]),
    ).toEqual({
      maxUploadBytes: 128,
      maxBodyBytes: 128 + 1024 * 1024,
    })
  })

  it('falls back to the module schema default when the entry omits maxBytes', () => {
    expect(
      uploadLimits(kestrelFor('media/default'), { '@michaelthielemann/kestrel-media-default': media(mediaSchema) }, [
        { use: '@michaelthielemann/kestrel-media-default', config: {} },
      ]),
    ).toEqual({
      maxUploadBytes: 5242880,
      maxBodyBytes: 5242880 + 1024 * 1024,
    })
  })

  it('returns unknown limits when no media module is configured', () => {
    expect(
      uploadLimits(kestrelFor(undefined), { '@michaelthielemann/kestrel-sanitize-svg': sanitize }, [
        { use: '@michaelthielemann/kestrel-sanitize-svg', config: {} },
      ]),
    ).toEqual({
      maxUploadBytes: null,
      maxBodyBytes: undefined,
    })
  })

  it('throws when a media module is configured but maxBytes cannot be determined', () => {
    expect(() =>
      uploadLimits(kestrelFor('media/default'), { '@michaelthielemann/kestrel-media-default': media() }, [
        { use: '@michaelthielemann/kestrel-media-default', config: {} },
      ]),
    ).toThrow(/maxBytes/)
    expect(() =>
      uploadLimits(kestrelFor('media/default'), { '@michaelthielemann/kestrel-media-default': media() }, [
        { use: '@michaelthielemann/kestrel-media-default', config: { maxBytes: '5' } },
      ]),
    ).toThrow(/maxBytes/)
  })
})

describe('minPasswordLength', () => {
  const accounts = (configSchema?: ModuleLike['configSchema']): ModuleLike => ({
    name: 'authn/multi',
    ...(configSchema ? { configSchema } : {}),
  })
  const accountsSchema: ModuleLike['configSchema'] = {
    safeParse: (value) => {
      const raw = (typeof value === 'object' && value !== null ? value : {}) as { minPasswordLength?: unknown }
      return { success: true, data: { minPasswordLength: 12, ...raw } }
    },
  }
  const entry = (config: Record<string, unknown>) => [{ use: '@michaelthielemann/kestrel-authn-multi', config }]

  it('reads the minimum from the module registering authn.createUser', () => {
    expect(
      minPasswordLength(
        kestrelFor('authn/multi'),
        { '@michaelthielemann/kestrel-authn-multi': accounts(accountsSchema) },
        entry({ minPasswordLength: 16 }),
      ),
    ).toBe(16)
  })

  it('takes the module schema default when the entry omits it', () => {
    expect(
      minPasswordLength(
        kestrelFor('authn/multi'),
        { '@michaelthielemann/kestrel-authn-multi': accounts(accountsSchema) },
        entry({}),
      ),
    ).toBe(12)
  })

  it('falls back to 12 when no module registers authn.createUser', () => {
    expect(
      minPasswordLength(kestrelFor(undefined), { '@michaelthielemann/kestrel-sanitize-svg': sanitize }, [
        { use: '@michaelthielemann/kestrel-sanitize-svg', config: {} },
      ]),
    ).toBe(12)
  })

  it('falls back to 12 when the config carries no usable number', () => {
    expect(
      minPasswordLength(kestrelFor('authn/multi'), { '@michaelthielemann/kestrel-authn-multi': accounts() }, entry({})),
    ).toBe(12)
    expect(
      minPasswordLength(
        kestrelFor('authn/multi'),
        { '@michaelthielemann/kestrel-authn-multi': accounts() },
        entry({ minPasswordLength: '16' }),
      ),
    ).toBe(12)
    expect(
      minPasswordLength(
        kestrelFor('authn/multi'),
        { '@michaelthielemann/kestrel-authn-multi': accounts() },
        entry({ minPasswordLength: 0 }),
      ),
    ).toBe(12)
  })
})

describe('maxUploadPixels', () => {
  const entry = (config: unknown) => [{ use: '@michaelthielemann/kestrel-media-default', config }]

  it('reads maxPixels from the module registering media.upload', () => {
    expect(
      maxUploadPixels(
        kestrelFor('media/default'),
        { '@michaelthielemann/kestrel-media-default': media() },
        entry({ maxPixels: 52_000_000 }),
      ),
    ).toBe(52_000_000)
  })

  it('answers null when the config sets none, sets a value that is no count, or no module registers the step', () => {
    expect(
      maxUploadPixels(kestrelFor('media/default'), { '@michaelthielemann/kestrel-media-default': media() }, entry({})),
    ).toBeNull()
    expect(
      maxUploadPixels(
        kestrelFor('media/default'),
        { '@michaelthielemann/kestrel-media-default': media() },
        entry({ maxPixels: 0 }),
      ),
    ).toBeNull()
    expect(
      maxUploadPixels(
        kestrelFor(undefined),
        { '@michaelthielemann/kestrel-media-default': media() },
        entry({ maxPixels: 5 }),
      ),
    ).toBeNull()
  })
})
