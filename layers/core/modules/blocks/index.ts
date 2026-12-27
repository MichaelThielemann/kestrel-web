import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addTemplate, defineNuxtModule, updateTemplates, useLogger } from '@nuxt/kit'
import { blockSchema } from '../../block-schema'
import { siteZoneBlockFields, stampBlockFieldTypes } from '../../field-types'
import type { FieldTypes } from '../../field-types'
import { assertReadMarks } from '../../unread-marks'
import { fieldTypesEntry, loadFieldTypes } from '../consumer-entries/field-types-entry'
import { registerKestrelAlias } from '../shared/alias'
import { SIBLING_IMAGE_EXTENSIONS } from './extract-block'
import { assertCollectionImageSizes } from './collection-sizes'
import { nameFieldImageSizes } from './field-sizes'
import { offerableLayouts, renderLayoutRegistry } from './layouts'
import { applyBlockLock } from './lock-apply'
import { MIGRATIONS_DIR_DEFAULT } from '../migrations/scan'
import { ownBodySchemaFiles } from '../schemas/scan'
import { assertNoRawHtml, rawHtmlProblems } from './raw-html'
import { IMAGE_SIZES_FILE, renderImageSizesJson } from './image-sizes'
import {
  BLOCKS_DIR,
  collectBlockSfcs,
  collectImageSizeCatalog,
  collectImageSizeFiles,
  extractBlocks,
  nestedBlockFiles,
  nestedBlockWarning,
  renderBlockImagesModule,
  renderBlocksModule,
  renderImageSizesModule,
} from './scan'
import type { SerializedBlock } from '../../app/types/kestrel'
import type { ImageSizeCatalog } from './scan'

const BLOCK_WATCH_EXTENSIONS = ['.vue', ...SIBLING_IMAGE_EXTENSIONS.map((extension) => `.${extension}`)]

const VIRTUAL_ID = '#kestrel/blocks'
const TEMPLATE = 'kestrel/blocks.mjs'
const IMAGES_VIRTUAL_ID = '#kestrel/block-images'
const IMAGES_TEMPLATE = 'kestrel/block-images.mjs'
const SIZES_VIRTUAL_ID = '#kestrel/image-sizes'
const SIZES_TEMPLATE = 'kestrel/image-sizes.mjs'
const SIZES_TYPES = fileURLToPath(new URL('../../types/image-sizes.d.ts', import.meta.url))
const ZONE_FIELDS_VIRTUAL_ID = '#kestrel/zone-fields'
const ZONE_FIELDS_TEMPLATE = 'kestrel/zone-fields.mjs'
const ZONE_FIELDS_TYPES = fileURLToPath(new URL('../../types/zone-fields.d.ts', import.meta.url))
const SCHEMA_FILE = 'pages.body.json'
const IMAGE_SIZES_SCHEMA_FILE = 'image-sizes.json'
const TYPES = fileURLToPath(new URL('../../types/blocks.d.ts', import.meta.url))

const LAYOUTS_VIRTUAL_ID = '#kestrel/layouts'
const LAYOUTS_TEMPLATE = 'kestrel-layouts.mjs'
const LAYOUTS_TYPES = fileURLToPath(new URL('../../types/layouts.d.ts', import.meta.url))

const CONFIG_TYPES = fileURLToPath(new URL('../../types/kestrel-config.d.ts', import.meta.url))

interface ModuleOptions {
  blockImagesDir?: string
  migrationsDir?: string
}

function textOf(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

function writeIfChanged(path: string, contents: string): void {
  if (textOf(path) === contents) return
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

export default defineNuxtModule<ModuleOptions>({
  meta: { name: 'kestrel-blocks', configKey: 'kestrel' },
  defaults: { blockImagesDir: undefined, migrationsDir: undefined },
  async setup(options, nuxt) {
    const fieldTypes: FieldTypes = await loadFieldTypes(nuxt.options.rootDir)
    assertReadMarks(fieldTypes)
    const fieldTypesFile = fieldTypesEntry(nuxt.options.rootDir)
    if (fieldTypesFile !== undefined) nuxt.options.watch.push(fieldTypesFile)
    const roots = nuxt.options._layers.map((layer) => layer.cwd)
    const schemaPath = join(nuxt.options.buildDir, 'kestrel', SCHEMA_FILE)
    const imageSizesPath = join(nuxt.options.buildDir, 'kestrel', IMAGE_SIZES_SCHEMA_FILE)
    const imagesDir = options.blockImagesDir ? resolve(nuxt.options.rootDir, options.blockImagesDir) : undefined

    const logger = useLogger('kestrel-blocks')
    const warned = new Set<string>()
    const warnOnce = (warning: string): void => {
      if (warned.has(warning)) return
      warned.add(warning)
      logger.warn(warning)
    }
    assertNoRawHtml(roots, nuxt.options.rootDir, nuxt.options.dev || nuxt.options._prepare ? warnOnce : undefined)
    const scan = (): { paths: string[]; definitions: SerializedBlock[]; catalog: ImageSizeCatalog } => {
      const paths = collectBlockSfcs(roots)
      const declared = stampBlockFieldTypes(
        extractBlocks(paths, undefined, undefined, imagesDir, nuxt.options.rootDir, warnOnce),
        fieldTypes,
      )
      const catalog = collectImageSizeCatalog(paths, declared, collectImageSizeFiles(roots))
      const definitions = nameFieldImageSizes(declared, catalog)
      const nested = nestedBlockFiles(roots).map((file) => nestedBlockWarning(file, nuxt.options.rootDir))
      for (const warning of [...catalog.warnings, ...nested, ...rawHtmlProblems(roots, nuxt.options.rootDir)])
        warnOnce(warning)
      return { paths, definitions, catalog }
    }

    await assertCollectionImageSizes(
      nuxt.options.rootDir,
      nuxt.options.buildDir,
      nuxt.options.alias,
      () => scan().catalog.sizes,
      warnOnce,
    )

    applyBlockLock({
      rootDir: nuxt.options.rootDir,
      migrationsDir: resolve(nuxt.options.rootDir, options.migrationsDir ?? MIGRATIONS_DIR_DEFAULT),
      definitions: () => scan().definitions,
      mode: nuxt.options.dev ? 'dev' : nuxt.options._prepare ? 'prepare' : 'build',
      env: process.env,
      log: (line) => logger.warn(line),
    })

    const generate = (): string => {
      const { paths, definitions, catalog } = scan()
      writeIfChanged(schemaPath, `${JSON.stringify(blockSchema(definitions, fieldTypes), null, 2)}\n`)
      writeIfChanged(imageSizesPath, renderImageSizesJson(catalog.sizes))
      return renderBlocksModule(paths, definitions, catalog.sizes, catalog.labels)
    }

    const template = addTemplate({ filename: TEMPLATE, write: true, getContents: generate })

    const sizesTemplate = addTemplate({
      filename: SIZES_TEMPLATE,
      write: true,
      getContents: () => renderImageSizesModule(scan().catalog.sizes),
    })
    registerKestrelAlias(nuxt, SIZES_VIRTUAL_ID, sizesTemplate.dst)

    const zoneFieldsTemplate = addTemplate({
      filename: ZONE_FIELDS_TEMPLATE,
      write: true,
      getContents: () =>
        `export const siteZoneBlockFields = ${JSON.stringify(siteZoneBlockFields(scan().definitions))};\n`,
    })
    registerKestrelAlias(nuxt, ZONE_FIELDS_VIRTUAL_ID, zoneFieldsTemplate.dst, { nuxt: false, vite: false })

    const generateImages = (): string =>
      renderBlockImagesModule(
        stampBlockFieldTypes(extractBlocks(collectBlockSfcs(roots), undefined, undefined, imagesDir), fieldTypes),
      )
    const imagesTemplate = addTemplate({ filename: IMAGES_TEMPLATE, write: true, getContents: generateImages })

    let layoutNames: string[] = []
    nuxt.hook('app:resolve', (app) => {
      layoutNames = offerableLayouts(app.layouts ?? {})
    })
    const layoutsTemplate = addTemplate({
      filename: LAYOUTS_TEMPLATE,
      write: true,
      getContents: () => renderLayoutRegistry(layoutNames),
    })

    registerKestrelAlias(nuxt, VIRTUAL_ID, template.dst, { nuxt: false })
    registerKestrelAlias(nuxt, IMAGES_VIRTUAL_ID, imagesTemplate.dst, { nuxt: false, nitro: false })
    registerKestrelAlias(nuxt, LAYOUTS_VIRTUAL_ID, layoutsTemplate.dst, { nuxt: false })

    nuxt.hook('nitro:config', (config) => {
      config.typescript ??= {}
      config.typescript.tsConfig ??= {}
      config.typescript.tsConfig.include = [
        ...(config.typescript.tsConfig.include ?? []),
        TYPES,
        SIZES_TYPES,
        ZONE_FIELDS_TYPES,
      ]
    })

    nuxt.hook('prepare:types', ({ references }) => {
      references.push({ path: TYPES })
      references.push({ path: SIZES_TYPES })
      references.push({ path: LAYOUTS_TYPES })
      references.push({ path: CONFIG_TYPES })
    })

    const blockDirs = roots.map((root) => resolve(root, BLOCKS_DIR))
    const sizeFiles = roots.map((root) => resolve(root, IMAGE_SIZES_FILE))
    const watchDirs = imagesDir ? [...blockDirs, imagesDir] : blockDirs
    nuxt.hook('builder:watch', async (_event, path) => {
      const absolute = resolve(nuxt.options.srcDir, path)
      const isBlock =
        BLOCK_WATCH_EXTENSIONS.some((extension) => absolute.endsWith(extension)) &&
        watchDirs.some((dir) => absolute.startsWith(`${dir}/`))
      const isSizes = sizeFiles.includes(absolute)
      if (!isBlock && !isSizes) return
      const before = textOf(schemaPath)
      await updateTemplates({
        filter: (candidate) =>
          candidate.filename === TEMPLATE ||
          candidate.filename === IMAGES_TEMPLATE ||
          candidate.filename === SIZES_TEMPLATE ||
          candidate.filename === ZONE_FIELDS_TEMPLATE,
      })
      if (ownBodySchemaFiles(nuxt.options.rootDir).length > 0 && textOf(schemaPath) !== before)
        await nuxt.callHook('restart')
    })
  },
})
