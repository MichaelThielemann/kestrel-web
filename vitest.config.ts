import { fileURLToPath } from 'node:url'
import { defineVitestProject } from '@nuxt/test-utils/config'
import { defineConfig, defaultExclude } from 'vitest/config'

const adminAppDir = fileURLToPath(new URL('./layers/admin/app', import.meta.url))
const coreLayerDir = fileURLToPath(new URL('./layers/core', import.meta.url))
const collectionsUiEntry = fileURLToPath(new URL('./layers/core/collections-ui/index.ts', import.meta.url))
const castEntry = fileURLToPath(new URL('./layers/core/app/utils/cast.ts', import.meta.url))
const configEntry = fileURLToPath(new URL('./layers/core/config/index.ts', import.meta.url))
const optionalModulesNone = fileURLToPath(
  new URL('./layers/core/module-registry/optional-modules.none.ts', import.meta.url),
)
const pipelinesEntry = fileURLToPath(new URL('./layers/core/pipelines/index.ts', import.meta.url))
const moduleRegistryEntry = fileURLToPath(new URL('./layers/core/module-registry/index.ts', import.meta.url))
const consumerLoggerEntry = fileURLToPath(
  new URL('./layers/core/modules/consumer-entries/logger.default.ts', import.meta.url),
)
const playgroundDir = fileURLToPath(new URL('./playground', import.meta.url))

const DOM_TEST_PATTERN = '**/*.dom.test.ts'
const TIMEOUTS = { testTimeout: 30_000, hookTimeout: 30_000, expect: { poll: { timeout: 20_000 } } }
const removeTempDirs = fileURLToPath(new URL('./test-setup/remove-temp-dirs.ts', import.meta.url))
const waitForSetup = fileURLToPath(new URL('./test-setup/wait-for.ts', import.meta.url))

export default defineConfig({
  test: {
    projects: [
      {
        resolve: {
          alias: [
            { find: '#kestrel/collections-ui', replacement: collectionsUiEntry },
            { find: '#kestrel/cast', replacement: castEntry },
            { find: '#kestrel/consumer-logger', replacement: consumerLoggerEntry },
            { find: '#kestrel/pipelines', replacement: pipelinesEntry },
            { find: /^#kestrel-admin\//, replacement: `${adminAppDir}/` },
            { find: /^#kestrel-core\//, replacement: `${coreLayerDir}/` },
          ],
        },
        test: {
          ...TIMEOUTS,
          name: 'admin',
          setupFiles: [removeTempDirs, waitForSetup],
          css: { include: [/_tokens\.scss/] },
          include: ['layers/admin/**/*.test.ts'],
          exclude: [...defaultExclude, DOM_TEST_PATTERN],
          environment: 'node',
        },
      },
      {
        resolve: {
          alias: [
            { find: '#kestrel/cast', replacement: castEntry },
            { find: '#kestrel/collections-ui', replacement: collectionsUiEntry },
            { find: '#kestrel/config', replacement: configEntry },
            { find: '#kestrel/consumer-logger', replacement: consumerLoggerEntry },
            { find: '#kestrel/optional-modules', replacement: optionalModulesNone },
            { find: '#kestrel/pipelines', replacement: pipelinesEntry },
            { find: '#kestrel/modules', replacement: moduleRegistryEntry },
            { find: /^#kestrel-admin\//, replacement: `${adminAppDir}/` },
            { find: /^#kestrel-core\//, replacement: `${coreLayerDir}/` },
          ],
        },
        test: {
          ...TIMEOUTS,
          name: 'rest',
          setupFiles: [removeTempDirs, waitForSetup],
          include: ['layers/**/*.test.ts', 'packages/**/*.test.ts', 'scripts/**/*.test.ts'],
          exclude: [...defaultExclude, 'layers/admin/**', DOM_TEST_PATTERN],
          environment: 'node',
        },
      },
      await defineVitestProject({
        test: {
          ...TIMEOUTS,
          name: 'components',
          css: { include: [/_tokens\.scss/] },
          include: ['layers/**/*.dom.test.ts'],
          environment: 'nuxt',
          environmentOptions: { nuxt: { rootDir: playgroundDir, domEnvironment: 'jsdom' } },
          execArgv: ['--no-experimental-webstorage'],
          setupFiles: [
            removeTempDirs,
            waitForSetup,
            fileURLToPath(new URL('./test-setup/match-media.ts', import.meta.url)),
            fileURLToPath(new URL('./test-setup/resize-observer.ts', import.meta.url)),
          ],
        },
      }),
    ],
  },
})
