import { describe, expect, it } from 'vitest'
import { loadOnDemand, type ManifestChunk } from './prefetch'

describe('loadOnDemand', () => {
  it('turns prefetch off for a named chunk and what it imports, and leaves every other chunk as it is', () => {
    const manifest: Record<string, ManifestChunk> = {
      'app/page.vue': { src: 'app/page.vue', imports: ['_shared.js'], prefetch: true },
      'app/block.vue': { src: 'app/block.vue', imports: ['_other.js'], prefetch: true },
      'app/limits.ts': { src: 'app/limits.ts', imports: ['_parser.js', '_gone.js'], prefetch: true },
      '_parser.js': { imports: ['_shared.js', 'app/limits.ts'], prefetch: true },
      '_shared.js': { prefetch: true },
      '_other.js': { prefetch: true },
    }
    loadOnDemand(manifest, (src) => src.endsWith('/limits.ts'))
    expect(
      Object.keys(manifest)
        .filter((key) => manifest[key]?.prefetch === false)
        .sort(),
    ).toEqual(['_parser.js', '_shared.js', 'app/limits.ts'])
  })
})
