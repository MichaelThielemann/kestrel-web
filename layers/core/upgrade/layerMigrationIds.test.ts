import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { layerMigrationIdsOf, withLayerMigrationIds } from './layerMigrationIds'
import { tempDir } from '../../../test-setup/temp-dir.ts'

const PLAYGROUND = resolve(import.meta.dirname, '../../../playground')
const roots: string[] = []

function project(files: Record<string, string>): string {
  const root = tempDir('kestrel-layer-migrations-')
  roots.push(root)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return root
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

const MODEL =
  'export const contentTypes = { pages: { kind: "multi", fields: { slug: "string", body: "json" } } };\nexport const contentModel = { locales: [], types: contentTypes };\nexport const features = [] as const;\n'
const HOURS = `<script setup lang="ts">
defineProps({ opens: timeField({ label: 'Opens' }) })
defineBlock({ label: 'Hours' })
</script>

<template><p /></template>
`
const GALLERY = `<script setup lang="ts">
defineProps({ title: textField({ label: 'Title' }) })
defineBlock({ label: 'Gallery' })
</script>

<template><p /></template>
`

describe("the ids of the layer's own content migrations", () => {
  it('name the migration of each collection whose blocks hold a time prop', async () => {
    expect(await layerMigrationIdsOf(PLAYGROUND)).toEqual(
      expect.arrayContaining(['kestrel-web.block-time-of-day-pages']),
    )
  })

  it('are none for a project whose blocks hold no time prop', async () => {
    expect(await layerMigrationIdsOf(project({ 'shared/model.ts': MODEL, 'app/blocks/Gallery.vue': GALLERY }))).toEqual(
      [],
    )
  })

  it('are none, and no failure, for a root that is no project', async () => {
    expect(await layerMigrationIdsOf(project({}))).toEqual([])
  })

  it('include a time prop of a block that an extended Nuxt layer brings', async () => {
    const root = project({
      'nuxt.config.ts': 'export default { extends: ["./hours-layer"] };\n',
      'shared/model.ts': MODEL,
      'hours-layer/nuxt.config.ts': 'export default {};\n',
      'hours-layer/app/blocks/Hours.vue': HOURS,
    })
    expect(await layerMigrationIdsOf(root)).toEqual(['kestrel-web.block-time-of-day-pages'])
  })

  it('fail with the reason when the Nuxt config of the project does not load', async () => {
    const root = project({
      'nuxt.config.ts': 'throw new Error("config broke");\n',
      'shared/model.ts': MODEL,
      'app/blocks/Hours.vue': HOURS,
    })
    await expect(layerMigrationIdsOf(root)).rejects.toThrow('config broke')
  })

  it('fail with the reason when the content model does not load', async () => {
    const root = project({ 'shared/model.ts': 'throw new Error("model broke");\n', 'app/blocks/Hours.vue': HOURS })
    await expect(layerMigrationIdsOf(root)).rejects.toThrow('model broke')
    await expect(withLayerMigrationIds({}, root)).rejects.toThrow('model broke')
  })

  it("follow the ids of the project's migration files, with or without the migrations feature", async () => {
    const root = project({ 'shared/model.ts': MODEL, 'app/blocks/Hours.vue': HOURS })
    expect(await withLayerMigrationIds({ contentMigrations: ['own'] }, root)).toEqual({
      contentMigrations: ['own', 'kestrel-web.block-time-of-day-pages'],
    })
    expect(await withLayerMigrationIds({}, root)).toEqual({
      contentMigrations: ['kestrel-web.block-time-of-day-pages'],
    })
    const plain = { contentMigrations: ['own'] }
    expect(
      await withLayerMigrationIds(plain, project({ 'shared/model.ts': MODEL, 'app/blocks/Gallery.vue': GALLERY })),
    ).toBe(plain)
  })
})
