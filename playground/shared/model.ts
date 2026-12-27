import type { ContentModelType, Feature, UntranslatedPagesPolicy } from '#kestrel/pipelines'
import type fieldTypes from './field-types'
import { inputsType, withInputs } from './inputs'

export const locales = ['de', 'en'] as const
export const defaultLocale = 'de'

export const prefixPrimary = false

export const untranslatedPages: UntranslatedPagesPolicy = 'redirect'
export const previewBanner = true

export const homeSlug = 'home'

export const reviewWorkflow = process.env.KESTREL_PLAYGROUND_WORKFLOW === 'review'

export type Locale = (typeof locales)[number]

const siteTypes = {
  settings: {
    kind: 'single',
    fields: {
      title: { type: 'text', required: true, localized: true },
      titlePosition: { type: 'enum', options: ['suffix', 'prefix'] },
      titleSeparator: { type: 'text' },
      description: { type: 'text', localized: true },
      navigation: { type: 'json', localized: true },
    },
  },
  redirects: {
    kind: 'single',
    fields: {
      rules: { type: 'json' },
    },
  },
  pages: {
    kind: 'multi',
    fields: {
      slug: { type: 'slug', required: true, localized: true },
      title: { type: 'text', required: true, localized: true },
      body: { type: 'json', localized: true },
      seo: { type: 'json', localized: true },
      status: { type: 'enum', options: ['draft', 'finished', 'published'], required: true, localized: true },
      shareImage: { type: 'ref', to: 'media' },
      parent: { type: 'ref', to: 'pages' },
      accent: { type: 'color' },
      layout: { type: 'text' },
    },
  },
  blog: {
    kind: 'multi',
    mount: true,
    fields: {
      slug: { type: 'slug', required: true, localized: true },
      title: { type: 'text', required: true, localized: true },
      body: { type: 'json', localized: true },
      seo: { type: 'json', localized: true },
      status: {
        type: 'enum',
        options: reviewWorkflow ? ['draft', 'review', 'published'] : ['draft', 'finished', 'published'],
        required: true,
        localized: true,
      },
      starts: { type: 'date' },
      zone: { type: 'timeZone' },
      doors: { type: 'time' },
      period: { type: 'dateRange' },
      hours: { type: 'dateRange' },
      days: { type: 'dateRange' },
    },
  },
  team: {
    kind: 'multi',
    fields: {
      name: { type: 'text', required: true },
      role: { type: 'text', localized: true },
      bio: { type: 'richtext', localized: true },
      photo: { type: 'ref', to: 'media' },
      department: { type: 'ref', to: 'departments' },
      profile: { type: 'ref', to: 'pages' },
      phone: { type: 'text' },
      status: { type: 'enum', options: ['draft', 'finished', 'published'], required: true, localized: true },
    },
  },
  departments: {
    kind: 'multi',
    fields: {
      name: { type: 'text', required: true, localized: true },
      floor: { type: 'number' },
    },
  },
} satisfies Record<string, ContentModelType<keyof typeof fieldTypes>>

export const contentTypes: typeof siteTypes = withInputs ? Object.assign({ inputs: inputsType }, siteTypes) : siteTypes

export type ContentTypeName = keyof typeof contentTypes

export const contentModel = { locales: [...locales], defaultLocale, types: contentTypes }

export const features = [
  'references',
  'links',
  'delivery',
  'redirects',
  'images',
  'replication',
  'ratelimit',
  'audit',
  'sanitizeSvg',
  'insights',
  'revisions',
  'trash',
  'presence',
  'inbox',
  'bulk',
] as const satisfies readonly Feature[]
