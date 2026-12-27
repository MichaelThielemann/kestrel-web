const publicDir = process.env.KESTREL_E2E_PUBLIC_DIR
const layerDir = process.env.KESTREL_E2E_LAYER_DIR

export default defineNuxtConfig({
  compatibilityDate: '2026-08-28',
  ...(publicDir === undefined || publicDir === '' ? {} : { dir: { public: publicDir } }),
  extends: ['..', ...(layerDir === undefined || layerDir === '' ? [] : [layerDir])],
  modules: ['@nuxt/eslint'],
  runtimeConfig: { public: { kestrelTimeZone: 'Europe/Berlin' } },
  routeRules: { '/own-hsts': { headers: { 'strict-transport-security': 'max-age=60; includeSubDomains' } } },

  typescript: {
    tsConfig: {
      exclude: ['../../../kestrel/**', '../server/**', '../pipelines/**', '../../packages/create-kestrel/template/**'],
    },
  },
})
