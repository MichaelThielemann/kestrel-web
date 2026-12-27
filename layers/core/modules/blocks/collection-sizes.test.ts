import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tempDir } from '../../../../test-setup/temp-dir.ts'
import { assertCollectionImageSizes } from './collection-sizes'

const root = tempDir('kestrel-sizes-')
mkdirSync(join(root, 'shared'))
writeFileSync(
  join(root, 'shared/collections-ui.ts'),
  `import { defineCollectionsUi } from "#kestrel/collections-ui";
export default defineCollectionsUi({ team: { label: { singular: "Person", plural: "Team" }, fieldOverrides: { photo: { options: { imageSizes: ["portrait"] } } } } });
`,
)

const portrait = {
  name: 'portrait',
  width: 320,
  height: 320,
  fit: 'cover' as const,
  format: 'webp' as const,
  quality: 82,
}
const aliases = { '#shared': join(root, 'shared'), '~': join(root, 'app') }
const check = (sizes: (typeof portrait)[], warnings: string[] = []) =>
  assertCollectionImageSizes(
    root,
    join(root, '.nuxt'),
    aliases,
    () => sizes,
    (message) => warnings.push(message),
  )

describe('the image sizes of shared/collections-ui.ts at build time', () => {
  it('passes a declared name', async () => {
    const warnings: string[] = []
    await check([portrait], warnings)
    expect(warnings).toEqual([])
  })

  it('refuses the build for a name nothing declares', async () => {
    await expect(check([])).rejects.toThrow(/collectionsUi "team" field "photo".*"portrait"/)
  })

  it('says that a file which does not load is not checked, and why', async () => {
    const warnings: string[] = []
    await assertCollectionImageSizes(
      root,
      join(root, '.nuxt'),
      aliases,
      () => [],
      (message) => warnings.push(message),
      () => Promise.reject(new Error('no such module')),
    )
    expect(warnings).toEqual([expect.stringMatching(/no such module\. Fix: /)])
  })

  it('leaves a fault of the block scan to the place that reads the blocks next', async () => {
    const scan = (): never => {
      throw new Error('Notice.vue: fieldLayout does not name "note"')
    }
    await expect(
      assertCollectionImageSizes(root, join(root, '.nuxt'), aliases, scan, () => {}),
    ).resolves.toBeUndefined()
  })

  it('loads a file that imports through the aliases of the Nuxt config', async () => {
    const project = tempDir('kestrel-sizes-alias-')
    mkdirSync(join(project, 'shared'))
    mkdirSync(join(project, 'app'))
    writeFileSync(join(project, 'shared/names.ts'), `export const sizes = ["portrait"];\n`)
    writeFileSync(join(project, 'app/label.ts'), `export const singular = "Person";\n`)
    writeFileSync(
      join(project, 'shared/collections-ui.ts'),
      `import { sizes } from "#shared/names";
import { singular } from "~/label";
export default { team: { label: { singular, plural: "Team" }, fieldOverrides: { photo: { options: { imageSizes: sizes } } } } };
`,
    )
    const warnings: string[] = []
    await expect(
      assertCollectionImageSizes(
        project,
        join(project, '.nuxt'),
        { '#shared': join(project, 'shared'), '~': join(project, 'app') },
        () => [],
        (message) => warnings.push(message),
      ),
    ).rejects.toThrow(/"portrait"/)
    expect(warnings).toEqual([])
  })
})
