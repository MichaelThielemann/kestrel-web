import { fileURLToPath } from 'node:url'
import type { StorybookConfig } from '@storybook/vue3-vite'
import Vue from '@vitejs/plugin-vue'
import Unimport from 'unimport/unplugin'
import { mergeConfig } from 'vite'

const path = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url))

const adminApp = path('../layers/admin/app')
const coreLayer = path('../layers/core')
const consumerEntries = path('../layers/core/modules/consumer-entries')
const nuxtStubs = path('./nuxt-stubs.ts')
const siteStubs = path('./site-stubs.ts')

const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.ts'],
  addons: ['@storybook/addon-a11y', 'storybook-addon-pseudo-states'],
  framework: { name: '@storybook/vue3-vite', options: { docgen: false } },
  core: { disableTelemetry: true },
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      resolve: {
        alias: [
          { find: /^#kestrel-admin\//, replacement: `${adminApp}/` },
          { find: /^#kestrel-core\//, replacement: `${coreLayer}/` },
          { find: '#kestrel/cast', replacement: `${coreLayer}/app/utils/cast.ts` },
          { find: /^#kestrel\/(blocks|block-images|layouts|image-sizes)$/, replacement: siteStubs },
          { find: '#kestrel-insights-canvas', replacement: `${adminApp}/components/InsightsGraphUnavailable.vue` },
          { find: '#kestrel/collections-ui', replacement: `${coreLayer}/collections-ui/index.ts` },
          { find: '#kestrel/consumer-admin-i18n', replacement: `${consumerEntries}/admin-i18n.default.ts` },
          { find: '#kestrel/field-types', replacement: `${consumerEntries}/field-types.default.ts` },
          { find: '#kestrel/consumer-block-tags', replacement: `${consumerEntries}/block-tags.default.ts` },
          { find: /^#(app|imports)$/, replacement: nuxtStubs },
        ],
      },
      define: { 'import.meta.client': 'true', 'import.meta.server': 'false', 'import.meta.dev': 'false' },
      plugins: [
        Vue(),
        Unimport.vite({
          presets: ['vue'],
          imports: [
            'useCookie',
            'useState',
            'useNuxtApp',
            'useRuntimeConfig',
            'useRequestURL',
            'navigateTo',
            'useRouter',
            'useRoute',
            'useHead',
          ].map((name) => ({ name, from: nuxtStubs })),
          include: [/[\\/]layers[\\/].*\.(ts|vue)$/, /\.vue\?vue/],
        }),
      ],
    }),
}

export default config
