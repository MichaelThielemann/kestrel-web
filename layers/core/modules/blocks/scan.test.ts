import { describe, expect, it } from 'vitest'
import {
  collectImageSizeCatalog,
  collectImageSizeFiles,
  collectImageSizes,
  blockLayoutGaps,
  extractBlocks,
  nestedBlockFiles,
  nestedBlockWarning,
  relativeSource,
  renderBlockImagesModule,
  renderBlocksModule,
  renderImageSizesModule,
} from './scan'
import type { SerializedBlock } from '../../app/types/kestrel'
import type { ImageSize } from '../../app/utils/define-image-sizes'

describe('nestedBlockFiles', () => {
  it('names every .vue file in a subfolder of app/blocks, which the scan does not read', () => {
    const list = (dir: string) =>
      dir === '/root/app/blocks'
        ? ['Hero.vue', 'sections', 'sections/Banner.vue', 'sections/deep/Teaser.vue', 'sections/notes.md', 'Hero.webp']
        : []
    expect(nestedBlockFiles(['/root'], list)).toEqual([
      '/root/app/blocks/sections/Banner.vue',
      '/root/app/blocks/sections/deep/Teaser.vue',
    ])
  })

  it('names nothing when app/blocks is flat', () => {
    const list = () => ['Columns.vue', 'Hero.vue', 'Hero.webp']
    expect(nestedBlockFiles(['/root', '/layer'], list)).toEqual([])
  })

  it('names nothing when a layer has no app/blocks', () => {
    const list = () => {
      throw Object.assign(new Error('missing'), { code: 'ENOENT' })
    }
    expect(nestedBlockFiles(['/root'], list)).toEqual([])
  })

  it('reads the folder of each layer recursively by default', () => {
    const seen: string[] = []
    nestedBlockFiles(['/a', '/b'], (dir) => {
      seen.push(dir)
      return []
    })
    expect(seen).toEqual(['/a/app/blocks', '/b/app/blocks'])
  })

  it('warns with the file relative to the app root and says that blocks sit directly in app/blocks', () => {
    const warning = nestedBlockWarning('/root/app/blocks/sections/Banner.vue', '/root')
    expect(warning).toContain('app/blocks/sections/Banner.vue')
    expect(warning).toContain('directly in app/blocks/')
  })
})

describe('collectImageSizeFiles', () => {
  it('returns app/image-sizes.ts for every layer root where it exists', () => {
    const exists = (path: string) => path === '/root-a/app/image-sizes.ts'
    expect(collectImageSizeFiles(['/root-a', '/root-b'], exists)).toEqual(['/root-a/app/image-sizes.ts'])
  })

  it('contributes nothing when no layer has the file', () => {
    expect(collectImageSizeFiles(['/root-a', '/root-b'], () => false)).toEqual([])
  })
})

describe('collectImageSizes', () => {
  const block = (name: string, imageSizes?: SerializedBlock['imageSizes']): SerializedBlock => ({
    name,
    fields: {},
    ...(imageSizes ? { imageSizes } : {}),
  })

  it("merges block-declared and file-declared sizes, using the block's file basename as where", () => {
    const definitions = [block('image', [{ name: 'content', width: 1200, fit: 'inside', format: 'webp', quality: 82 }])]
    const paths = ['/root/app/blocks/Image.vue']
    const read = () => "export default defineImageSizes([{ name: 'teaser', width: 480, height: 320, fit: 'cover' }])"
    const sizes = collectImageSizes(paths, definitions, ['/root/app/image-sizes.ts'], read)
    expect(sizes).toEqual([
      { name: 'content', width: 1200, fit: 'inside', format: 'webp', quality: 82 },
      { name: 'teaser', width: 480, height: 320, fit: 'cover', format: 'webp', quality: 82 },
    ])
  })

  it("names the block's basename, not its full path, in a collision error", () => {
    const definitions = [block('image', [{ name: 'teaser', width: 480, fit: 'inside', format: 'webp', quality: 82 }])]
    const paths = ['/root/app/blocks/Image.vue']
    const read = () => "export default defineImageSizes([{ name: 'teaser', width: 600 }])"
    expect(() => collectImageSizes(paths, definitions, ['/root/app/image-sizes.ts'], read)).toThrow(
      /Image\.vue and \/root\/app\/image-sizes\.ts/,
    )
  })

  it('a missing app/image-sizes.ts contributes nothing', () => {
    const definitions = [block('image')]
    expect(collectImageSizes(['/root/app/blocks/Image.vue'], definitions, [])).toEqual([])
  })

  it('two layers declaring the same name identically merge to one entry', () => {
    const read = (path: string) =>
      path.includes('root-a')
        ? "export default defineImageSizes([{ name: 'teaser', width: 480 }])"
        : "export default defineImageSizes([{ name: 'teaser', width: 480 }])"
    const sizes = collectImageSizes([], [], ['/root-a/app/image-sizes.ts', '/root-b/app/image-sizes.ts'], read)
    expect(sizes).toEqual([{ name: 'teaser', width: 480, fit: 'inside', format: 'webp', quality: 82 }])
  })

  it('two layers declaring the same name differently throw', () => {
    const read = (path: string) =>
      path.includes('root-a')
        ? "export default defineImageSizes([{ name: 'teaser', width: 480 }])"
        : "export default defineImageSizes([{ name: 'teaser', width: 600 }])"
    expect(() => collectImageSizes([], [], ['/root-a/app/image-sizes.ts', '/root-b/app/image-sizes.ts'], read)).toThrow(
      /image size "teaser" is declared differently in \/root-a\/app\/image-sizes\.ts and \/root-b\/app\/image-sizes\.ts/,
    )
  })
})

describe('collectImageSizeCatalog', () => {
  const block = (name: string, label: string, imageSizes: SerializedBlock['imageSizes']): SerializedBlock => ({
    name,
    label,
    fields: {},
    imageSizes,
  })
  const teaser: ImageSize = { name: 'teaser', width: 480, height: 320, fit: 'cover', format: 'webp', quality: 82 }
  const SIZE_KEYS = ['name', 'width', 'height', 'fit', 'format', 'quality']

  it('keeps the labels of app/image-sizes.ts apart from the sizes, whose entries keep their keys', () => {
    const read = () =>
      "export default defineImageSizes([{ name: 'teaser', width: 480, height: 320, fit: 'cover', label: { en: 'Teaser card', de: 'Teaser-Karte' } }])"
    const catalog = collectImageSizeCatalog([], [], ['/root/app/image-sizes.ts'], read)
    expect(catalog.sizes).toEqual([teaser])
    expect(catalog.labels).toEqual({ teaser: { en: 'Teaser card', de: 'Teaser-Karte' } })
    expect(catalog.warnings).toEqual([])
    for (const size of catalog.sizes) expect(Object.keys(size).every((key) => SIZE_KEYS.includes(key))).toBe(true)
  })

  it('merges a size two blocks declare into one entry and leaves it on both blocks', () => {
    const definitions = [block('hero', 'Hero', [teaser]), block('teaser', 'Teaser', [teaser])]
    const catalog = collectImageSizeCatalog(
      ['/root/app/blocks/Hero.vue', '/root/app/blocks/Teaser.vue'],
      definitions,
      [],
    )
    expect(catalog.sizes).toEqual([teaser])
    const contents = renderBlocksModule(
      ['/root/app/blocks/Hero.vue', '/root/app/blocks/Teaser.vue'],
      definitions,
      catalog.sizes,
      catalog.labels,
    )
    expect(contents.match(/"name": "teaser",\n\s*"width": 480/g)).toHaveLength(3)
  })

  it("takes a different label for the same size as no conflict: the first layer's label wins with a warning", () => {
    const read = (path: string) =>
      `export default defineImageSizes([{ name: 'teaser', width: 480, height: 320, fit: 'cover', label: '${path.includes('root-a') ? 'Teaser card' : 'Card'}' }])`
    const catalog = collectImageSizeCatalog([], [], ['/root-a/app/image-sizes.ts', '/root-b/app/image-sizes.ts'], read)
    expect(catalog.sizes).toEqual([teaser])
    expect(catalog.labels).toEqual({ teaser: 'Teaser card' })
    expect(catalog.warnings).toEqual([
      expect.stringMatching(
        /image size "teaser" is labelled differently in \/root-a\/app\/image-sizes\.ts and \/root-b\/app\/image-sizes\.ts/,
      ),
    ])
  })

  it('has no labels when no file declares one', () => {
    const definitions = [block('hero', 'Hero', [teaser])]
    expect(collectImageSizeCatalog(['/root/app/blocks/Hero.vue'], definitions, []).labels).toEqual({})
  })
})

describe('blockLayoutGaps', () => {
  it('names every block with a gap and leaves a block that fails for another reason to the build', () => {
    const sources: Record<string, string> = {
      '/root/app/blocks/Banner.vue':
        "<script setup lang=\"ts\">\ndefineProps({ title: textField(), subtitle: textField() })\ndefineBlock({ fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }] })\n</script>\n",
      '/root/app/blocks/Quote.vue': '<script setup lang="ts">\ndefineProps({ text: textField() })\n</script>\n',
      '/root/app/blocks/Broken.vue': '<script setup lang="ts">\ndefineProps<{ x: string }>()\n</script>\n',
    }
    const gaps = blockLayoutGaps(Object.keys(sources), (path) => sources[path] ?? '')
    expect(gaps).toEqual([expect.stringMatching(/^Banner\.vue: fieldLayout does not name "subtitle"/)])
  })
})

describe('extractBlocks', () => {
  it('reports a block with props but no field through the warning callback', () => {
    const read = () =>
      '<script setup lang="ts">\ndefineProps({ quote: String })\n</script>\n<template><div /></template>\n'
    const messages: string[] = []
    extractBlocks(['/root/app/blocks/Quote.vue'], read, undefined, undefined, undefined, (message) =>
      messages.push(message),
    )
    expect(messages).toEqual([
      'Quote.vue: prop "quote" carries no field factory — the block has no editable fields. Give each prop editors should fill a field factory such as `textField()`.',
    ])
  })

  it('passes the warning callback to every block it reads', () => {
    const read = (path: string) =>
      `<script setup lang="ts">\ndefineProps({ quote: String })\n</script>\n<template><div />${path}</template>\n`
    const messages: string[] = []
    extractBlocks(
      ['/root/app/blocks/Hero.vue', '/root/app/blocks/Banner.vue'],
      read,
      undefined,
      undefined,
      undefined,
      (message) => messages.push(message),
    )
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain('Hero.vue')
    expect(messages[1]).toContain('Banner.vue')
  })

  it('stops at a block whose fieldLayout leaves out a field, naming the file and the field', () => {
    const read = () =>
      "<script setup lang=\"ts\">\ndefineProps({ title: textField(), subtitle: textField() })\ndefineBlock({ fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }] })\n</script>\n<template><div /></template>\n"
    expect(() => extractBlocks(['/root/app/blocks/Banner.vue'], read)).toThrow(
      /Banner\.vue: fieldLayout does not name "subtitle"/,
    )
  })

  it("resolves a relative defineBlock image against the SFC's own directory", () => {
    const read = () =>
      '<script setup lang="ts">\ndefineBlock({ image: \'./Hero.png\' })\n</script>\n<template><div /></template>\n'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read)
    expect(definitions[0]?.imageFile).toBe('/root/app/blocks/Hero.png')
    expect(definitions[0]).not.toHaveProperty('image')
  })

  it('auto-detects a sibling image file with the same basename', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const exists = (path: string) => path === '/root/app/blocks/Hero.webp'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists)
    expect(definitions[0]?.imageFile).toBe('/root/app/blocks/Hero.webp')
  })

  it('prefers webp, then jpg, then jpeg, then png when several sibling images exist', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const exists = (path: string) =>
      ['/root/app/blocks/Hero.jpg', '/root/app/blocks/Hero.png', '/root/app/blocks/Hero.webp'].includes(path)
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists)
    expect(definitions[0]?.imageFile).toBe('/root/app/blocks/Hero.webp')
  })

  it('does not auto-detect when no sibling image extension matches', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, () => false)
    expect(definitions[0]).not.toHaveProperty('imageFile')
  })

  it('looks in the configured images directory instead of next to the SFC when set', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const exists = (path: string) =>
      path === '/root/app/block-images/Hero.webp' || path === '/root/app/blocks/Hero.webp'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists, '/root/app/block-images')
    expect(definitions[0]?.imageFile).toBe('/root/app/block-images/Hero.webp')
  })

  it('falls back to sibling detection when no images directory is configured', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const exists = (path: string) => path === '/root/app/blocks/Hero.webp'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists, undefined)
    expect(definitions[0]?.imageFile).toBe('/root/app/blocks/Hero.webp')
  })

  it('prefers webp, then jpg, then jpeg, then png in the configured images directory', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const exists = (path: string) =>
      [
        '/root/app/block-images/Hero.jpg',
        '/root/app/block-images/Hero.png',
        '/root/app/block-images/Hero.webp',
      ].includes(path)
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists, '/root/app/block-images')
    expect(definitions[0]?.imageFile).toBe('/root/app/block-images/Hero.webp')
  })

  it('an explicit defineBlock image wins over the configured images directory', () => {
    const read = () =>
      '<script setup lang="ts">\ndefineBlock({ image: \'./Explicit.png\' })\n</script>\n<template><div /></template>\n'
    const exists = (path: string) =>
      path === '/root/app/block-images/Hero.webp' || path === '/root/app/blocks/Explicit.png'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists, '/root/app/block-images')
    expect(definitions[0]?.imageFile).toBe('/root/app/blocks/Explicit.png')
  })

  it('an explicit defineBlock image wins over an auto-detected sibling', () => {
    const read = () =>
      '<script setup lang="ts">\ndefineBlock({ image: \'./Explicit.png\' })\n</script>\n<template><div /></template>\n'
    const exists = (path: string) => path === '/root/app/blocks/Hero.webp' || path === '/root/app/blocks/Explicit.png'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists)
    expect(definitions[0]?.imageFile).toBe('/root/app/blocks/Explicit.png')
  })

  it('an explicit absolute defineBlock image wins over an auto-detected sibling', () => {
    const read = () =>
      '<script setup lang="ts">\ndefineBlock({ image: \'/icons/hero.png\' })\n</script>\n<template><div /></template>\n'
    const exists = (path: string) => path === '/root/app/blocks/Hero.webp'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, exists)
    expect(definitions[0]?.image).toBe('/icons/hero.png')
    expect(definitions[0]).not.toHaveProperty('imageFile')
  })

  it('sets source to the SFC path relative to rootDir when rootDir is given', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, () => false, undefined, '/root')
    expect(definitions[0]?.source).toBe('app/blocks/Hero.vue')
  })

  it('omits source entirely when no rootDir is given', () => {
    const read = () => '<script setup lang="ts">\ndefineProps({})\n</script>\n<template><div /></template>\n'
    const definitions = extractBlocks(['/root/app/blocks/Hero.vue'], read, () => false)
    expect(definitions[0]).not.toHaveProperty('source')
  })
})

describe('relativeSource', () => {
  it('converts an absolute SFC path into a rootDir-relative POSIX path', () => {
    expect(relativeSource('/root', '/root/app/blocks/Hero.vue')).toBe('app/blocks/Hero.vue')
  })

  it('resolves a nested consumer directory the same way', () => {
    expect(relativeSource('/apps/site', '/apps/site/app/blocks/marketing/Hero.vue')).toBe(
      'app/blocks/marketing/Hero.vue',
    )
  })
})

describe('renderBlocksModule', () => {
  const block = (name: string, extra: Partial<SerializedBlock> = {}): SerializedBlock => ({
    name,
    fields: {},
    ...extra,
  })

  it('keeps an absolute image URL on blockDefinitions', () => {
    const contents = renderBlocksModule(
      ['/root/app/blocks/Hero.vue'],
      [block('hero', { image: '/icons/hero.png' })],
      [],
    )
    expect(contents).toContain('"image": "/icons/hero.png"')
  })

  it('exports the labels of the image sizes beside the sizes', () => {
    const contents = renderBlocksModule([], [], [], { teaser: { en: 'Teaser card' } })
    expect(contents).toContain('export const imageSizeLabels = {\n  "teaser": {\n    "en": "Teaser card"\n  }\n};')
  })

  it('exports an empty label map when no size is labelled', () => {
    expect(renderBlocksModule([], [], [])).toContain('export const imageSizeLabels = {};')
  })

  it('strips imageFile from blockDefinitions so no filesystem path reaches the client', () => {
    const contents = renderBlocksModule(
      ['/root/app/blocks/Hero.vue'],
      [block('hero', { imageFile: '/root/app/blocks/Hero.png' })],
      [],
    )
    expect(contents).not.toContain('imageFile')
    expect(contents).not.toContain('/root/app/blocks/Hero.png')
  })
})

describe('renderImageSizesModule', () => {
  const size: ImageSize = { name: 'content', width: 1200, fit: 'inside', format: 'webp', quality: 82 }

  it('exports the sizes as a plain array', () => {
    const contents = renderImageSizesModule([size])
    expect(contents).toContain('export const imageSizes = [')
    expect(contents).toContain('"name": "content"')
    expect(contents.endsWith('\n')).toBe(true)
  })

  it('emits an empty array when nothing declares a size', () => {
    expect(renderImageSizesModule([])).toBe('export const imageSizes = [];\n')
  })

  it('imports nothing so the module is safe to load from Nitro', () => {
    const contents = renderImageSizesModule([size])
    expect(contents).not.toContain('import')
    expect(contents).not.toContain('.vue')
  })
})

describe('renderBlockImagesModule', () => {
  const block = (name: string, extra: Partial<SerializedBlock> = {}): SerializedBlock => ({
    name,
    fields: {},
    ...extra,
  })

  it("imports each block's resolved image file and maps it by block name", () => {
    const contents = renderBlockImagesModule([
      block('hero', { imageFile: '/root/app/blocks/Hero.png' }),
      block('prose'),
    ])
    expect(contents).toContain('import _0 from "/root/app/blocks/Hero.png";')
    expect(contents).toContain('"hero": _0,')
    expect(contents).not.toContain('"prose"')
  })

  it('emits an empty map when no block declares a relative image', () => {
    const contents = renderBlockImagesModule([block('prose')])
    expect(contents).not.toContain('import')
    expect(contents).toContain('export const blockImages = {\n};')
  })
})
