import { describe, expect, it } from 'vitest'
import {
  hasModuleForStep,
  listedModules,
  moduleConfigForStep,
  moduleNameForStep,
  type ConfigEntry,
  type ModuleLike,
} from './modules'

const schema = (defaults: Record<string, unknown>): ModuleLike['configSchema'] => ({
  safeParse: (value) =>
    typeof value === 'object' && value !== null
      ? { success: true, data: { ...defaults, ...value } }
      : { success: false },
})

const media: ModuleLike = { name: 'media/default', configSchema: schema({ maxBytes: 5242880, prefix: 'media/' }) }
const images: ModuleLike = { name: 'images/default', configSchema: schema({ publicPath: '/media' }) }
const sanitize: ModuleLike = { name: 'sanitize/svg' }

const entries: ConfigEntry[] = [
  { use: '@acme/cms-media-store', config: { maxBytes: 42 } },
  { use: '@michaelthielemann/kestrel-images-default', config: {} },
  { use: '@michaelthielemann/kestrel-sanitize-svg', config: {} },
]

const loaded = {
  '@acme/cms-media-store': media,
  '@michaelthielemann/kestrel-images-default': images,
  '@michaelthielemann/kestrel-sanitize-svg': sanitize,
}

describe('moduleNameForStep', () => {
  it('finds a module by the owner name the booted step registry reports', () => {
    expect(moduleNameForStep(loaded, 'media/default')).toBe('media/default')
    expect(hasModuleForStep(loaded, 'sanitize/svg')).toBe(true)
  })

  it('finds nothing when no module registers the step', () => {
    expect(hasModuleForStep(loaded, undefined)).toBe(false)
    expect(moduleNameForStep(loaded, undefined)).toBeUndefined()
  })

  it('finds nothing when the owner name matches none of the loaded modules', () => {
    expect(moduleNameForStep({ '@acme/cms-media-store': media }, 'media/other')).toBeUndefined()
  })
})

describe('moduleConfigForStep', () => {
  it('returns the entry config of the matching module, filled in by the module schema', () => {
    expect(moduleConfigForStep(loaded, entries, 'media/default')).toEqual({ maxBytes: 42, prefix: 'media/' })
    expect(moduleConfigForStep(loaded, entries, 'images/default')).toEqual({ publicPath: '/media' })
  })

  it('returns undefined when no module registers the step', () => {
    expect(moduleConfigForStep(loaded, entries, undefined)).toBeUndefined()
  })

  it('falls back to the raw entry config when the module schema rejects it', () => {
    const broken: ModuleLike = { name: 'media/default', configSchema: { safeParse: () => ({ success: false }) } }
    expect(moduleConfigForStep({ x: broken }, [{ use: 'x', config: { maxBytes: 7 } }], 'media/default')).toEqual({
      maxBytes: 7,
    })
  })

  it('does not depend on the order of the entries or of the record', () => {
    const reversed = Object.fromEntries(Object.entries(loaded).reverse())
    expect(moduleConfigForStep(reversed, [...entries].reverse(), 'media/default')).toEqual({
      maxBytes: 42,
      prefix: 'media/',
    })
  })

  it('ignores a module that no entry lists', () => {
    expect(moduleConfigForStep(loaded, entries.slice(1), 'media/default')).toBeUndefined()
  })
})

describe('listedModules', () => {
  it('returns the modules the entries name, in the order of the entries, and leaves out a key no entry lists', () => {
    expect(listedModules(loaded, [entries[2]!, entries[0]!])).toEqual([sanitize, media])
  })

  it('skips an entry with no loaded module', () => {
    expect(listedModules({}, entries)).toEqual([])
  })
})
