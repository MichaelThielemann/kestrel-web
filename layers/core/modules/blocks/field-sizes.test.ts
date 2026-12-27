import { describe, expect, it } from 'vitest'
import { extractBlockDef } from './extract-block'
import { collectImageSizeCatalog } from './scan'
import { collectionImageSizeProblems } from '../../collection-image-sizes'
import { nameFieldImageSizes } from './field-sizes'
import type { SerializedBlock } from '../../app/types/kestrel'

const sfc = (script: string) => `<script setup lang="ts">\n${script}\n</script>\n<template><div /></template>\n`
const block = (script: string, file = 'Hero.vue'): SerializedBlock =>
  extractBlockDef(sfc(script), file, file, () => false, undefined, file)
const hero = "{ name: 'hero', width: 1920, height: 840, fit: 'cover' }"
const catalogOf = (definitions: SerializedBlock[], file?: string) =>
  collectImageSizeCatalog(
    definitions.map(
      (definition) => `/site/app/blocks/${definition.name.charAt(0).toUpperCase()}${definition.name.slice(1)}.vue`,
    ),
    definitions,
    file === undefined ? [] : ['/site/app/image-sizes.ts'],
    () => file ?? '',
  )
const sizesOf = (definition: SerializedBlock, field: string): unknown => definition.fields[field]?.options?.imageSizes

describe('image sizes at a media field', () => {
  it('adds the sizes a field declares, also in repeater rows, to the one list', () => {
    const definition = block(`defineProps({
      image: mediaField({ accept: 'image', imageSizes: [${hero}] }),
      rows: repeaterField({ fields: { logo: mediaField({ accept: 'image', imageSizes: [{ name: 'logo', width: 320 }] }) } }),
    })`)
    expect(catalogOf([definition]).sizes).toEqual([
      { name: 'hero', width: 1920, height: 840, fit: 'cover', format: 'webp', quality: 82 },
      { name: 'logo', width: 320, fit: 'inside', format: 'webp', quality: 82 },
    ])
  })

  it('names the sizes on the built field, whether declared there or named from a file or another field', () => {
    const owner = block(`defineProps({ image: mediaField({ accept: 'image', imageSizes: [${hero}] }) })`)
    const user = block(
      "defineProps({ image: mediaField({ accept: 'image', imageSizes: ['hero', 'card'] }) })",
      'Card.vue',
    )
    const definitions = [owner, user]
    const built = nameFieldImageSizes(
      definitions,
      catalogOf(definitions, "export default defineImageSizes([{ name: 'card', width: 480 }])"),
    )
    expect(sizesOf(built[0]!, 'image')).toEqual(['hero'])
    expect(sizesOf(built[1]!, 'image')).toEqual(['hero', 'card'])
    expect(built[1]!.imageSizes?.map((size) => size.name)).toEqual(['hero', 'card'])
  })

  it('refuses the same name with other numbers and names both places, cause and fix', () => {
    const one = block(`defineProps({ image: mediaField({ accept: 'image', imageSizes: [${hero}] }) })`)
    const two = block(
      "defineProps({ cover: mediaField({ accept: 'image', imageSizes: [{ name: 'hero', width: 800 }] }) })",
      'Card.vue',
    )
    expect(() => catalogOf([one, two])).toThrow(
      /"hero" is declared differently in Hero\.vue field "image" and Card\.vue field "cover".*Give one of them another name/,
    )
  })

  it('refuses a name that no block, field or app/image-sizes.ts declares, naming the field and where to declare it', () => {
    const definition = block("defineProps({ image: mediaField({ accept: 'image', imageSizes: ['missing'] }) })")
    expect(() => nameFieldImageSizes([definition], catalogOf([definition]))).toThrow(
      /Hero\.vue field "image".*"missing".*app\/image-sizes\.ts/,
    )
  })

  it('refuses an entry that is no size and no name, at the field it stands on', () => {
    expect(() =>
      block("defineProps({ image: mediaField({ accept: 'image', imageSizes: [{ name: 'x', width: 2 }] }) })"),
    ).toThrow(/Hero\.vue: media field "image".*width/)
    expect(() => block("defineProps({ image: mediaField({ accept: 'image', imageSizes: 'hero' }) })")).toThrow(
      /Hero\.vue: media field "image".*imageSizes/,
    )
  })
})

describe('image sizes named in collectionsUi', () => {
  const known = new Set(['hero'])
  const ui = (options: Record<string, unknown>) => ({ team: { fieldOverrides: { photo: { options } } } })

  it('takes a declared name', () => {
    expect(collectionImageSizeProblems(ui({ imageSizes: ['hero'] }), known)).toEqual([])
  })

  it('refuses an unknown name and a size written out, also in the rows of a repeater', () => {
    expect(collectionImageSizeProblems(ui({ imageSizes: ['nope'] }), known)).toEqual([
      expect.stringMatching(/collectionsUi "team" field "photo".*"nope".*app\/image-sizes\.ts/),
    ])
    expect(collectionImageSizeProblems(ui({ imageSizes: [{ name: 'a', width: 100 }] }), known)).toEqual([
      expect.stringMatching(/field "photo".*names only/),
    ])
    const rows = {
      team: {
        fieldOverrides: {
          links: {
            type: 'repeater',
            options: { fields: { icon: { type: 'media', options: { imageSizes: ['nope'] } } } },
          },
        },
      },
    }
    expect(collectionImageSizeProblems(rows, known)).toEqual([expect.stringMatching(/field "links\.icon"/)])
  })
})
