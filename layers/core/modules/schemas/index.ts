import { writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addTemplate, defineNuxtModule } from '@nuxt/kit'
import { registerKestrelAlias } from '../shared/alias'
import { bundledSchemaPaths, inlineSchemas, isOwnBodySchemaFile, renderSchemasModule, type SchemaSources } from './scan'

const VIRTUAL_ID = '#kestrel/schemas'
const TEMPLATE = 'kestrel/schemas.mjs'
const TYPES = fileURLToPath(new URL('../../types/schemas.d.ts', import.meta.url))
const NAVIGATION_DEFAULT = fileURLToPath(new URL('../../schemas/settings.navigation.json', import.meta.url))
const REDIRECTS_DEFAULT = fileURLToPath(new URL('../../schemas/redirects.rules.json', import.meta.url))

export default defineNuxtModule({
  meta: { name: 'kestrel-schemas', configKey: 'kestrel' },
  setup(_options, nuxt) {
    const sources: SchemaSources = {
      rootDir: nuxt.options.rootDir,
      buildDir: nuxt.options.buildDir,
      navigationDefault: NAVIGATION_DEFAULT,
      redirectsDefault: REDIRECTS_DEFAULT,
    }
    const template = addTemplate({
      filename: TEMPLATE,
      write: true,
      getContents: () => renderSchemasModule({ mode: 'paths', schemas: bundledSchemaPaths(sources) }),
    })
    registerKestrelAlias(nuxt, VIRTUAL_ID, template.dst)
    nuxt.options.watch.push(join(nuxt.options.rootDir, 'schemas'))

    nuxt.hook('builder:watch', async (_event, path) => {
      if (isOwnBodySchemaFile(nuxt.options.rootDir, resolve(nuxt.options.srcDir, path))) await nuxt.callHook('restart')
    })

    nuxt.hook('nitro:config', (config) => {
      config.typescript ??= {}
      config.typescript.tsConfig ??= {}
      config.typescript.tsConfig.include = [...(config.typescript.tsConfig.include ?? []), TYPES]
    })

    nuxt.hook('prepare:types', ({ references }) => {
      references.push({ path: TYPES })
    })

    nuxt.hook('nitro:build:public-assets', async () => {
      await writeFile(
        template.dst,
        renderSchemasModule({ mode: 'inline', schemas: inlineSchemas(bundledSchemaPaths(sources)) }),
      )
    })
  },
})
