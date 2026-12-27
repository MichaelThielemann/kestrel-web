import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanDirExports } from 'unimport'
import { describe, expect, it, vi } from 'vitest'

const layers = fileURLToPath(new URL('..', import.meta.url))
const scanned = readdirSync(layers).flatMap((layer) =>
  ['composables', 'utils', 'types'].map((dir) => join(layers, layer, 'app', dir)),
)

describe('the folders Nuxt scans for auto-imports', () => {
  it('can all be followed, so no consumer build warns about a file it has to skip', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      await scanDirExports(scanned, { types: true })
      expect(warn.mock.calls).toEqual([])
    } finally {
      warn.mockRestore()
    }
  })

  it('offer the types the admin re-exports under the file that declares them', async () => {
    const found = await scanDirExports([join(layers, 'admin', 'app', 'types')], { types: true })
    const from = found
      .filter((entry) => entry.name === 'MediaItem' || entry.name === 'FieldDef')
      .map((entry) => [entry.name, entry.from])
    expect(from.sort()).toEqual([
      ['FieldDef', join(layers, 'core', 'app', 'types', 'kestrel.ts')],
      ['MediaItem', join(layers, 'core', 'app', 'types', 'api.ts')],
    ])
  })
})
