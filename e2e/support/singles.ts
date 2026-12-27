import type { Page } from '@playwright/test'
import { isRecord } from './api.ts'

/** A single collection with the block editor and one without, which no model of the playground declares. */
export const SINGLES = { blocks: 'greeting', flat: 'imprint', system: 'banner' } as const

const NOTES = Array.from({ length: 16 }, (_, index) => `note${index + 1}`)

const STORED: Record<string, Record<string, unknown>> = {
  [SINGLES.blocks]: {
    body: [
      { id: 'g1', type: 'hero', props: { heading: 'Willkommen' } },
      { id: 'g2', type: 'prose', props: { body: '<p>Ein Absatz.</p>' } },
    ],
  },
  [SINGLES.flat]: { title: 'Impressum', ...Object.fromEntries(NOTES.map((name) => [name, `Absatz ${name}`])) },
  [SINGLES.system]: { body: [{ id: 'b1', type: 'hero', props: { heading: 'Hinweis' } }] },
}

function declared(pages: Record<string, unknown>, system: boolean): Record<string, unknown>[] {
  const fields = isRecord(pages.fields) ? pages.fields : {}
  const single = (name: string, label: string, field: string): Record<string, unknown> => ({
    ...pages,
    name,
    label: { singular: label, plural: label },
    mode: 'single',
    placement: 'rail',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    startPage: undefined,
    workflow: undefined,
    workingCopy: undefined,
    fields: { [field]: fields[field] },
    fieldLayout: [{ kind: 'row', fields: [field], tracks: [1] }],
    capabilities: {
      get: { method: 'GET', path: `/${name}` },
      getAny: { method: 'GET', path: `/${name}` },
      set: { method: 'PUT', path: `/${name}` },
    },
  })
  return [
    single(SINGLES.blocks, 'Begrüßung', 'body'),
    {
      ...single(SINGLES.flat, 'Impressum', 'title'),
      blocks: { enabled: false },
      editor: 'fields',
      fields: Object.fromEntries(['title', ...NOTES].map((name) => [name, fields.title])),
      fieldLayout: ['title', ...NOTES].map((name) => ({ kind: 'row', fields: [name], tracks: [1] })),
    },
    ...(system ? [{ ...single(SINGLES.system, 'Banner', 'body'), placement: 'system' }] : []),
  ]
}

function withBlocks(settings: Record<string, unknown>, pages: Record<string, unknown>): Record<string, unknown> {
  const own = isRecord(settings.fields) ? settings.fields : {}
  const body = isRecord(pages.fields) ? pages.fields.body : undefined
  const layout: unknown[] = Array.isArray(settings.fieldLayout) ? settings.fieldLayout : []
  const verbs = isRecord(settings.capabilities) ? settings.capabilities : {}
  return {
    ...settings,
    capabilities: { ...verbs, getAny: verbs.get },
    blocks: pages.blocks,
    editor: pages.editor,
    editorOwned: pages.editorOwned,
    fields: { ...own, body },
    fieldLayout: [...layout, { kind: 'row', fields: ['body'], tracks: [1] }],
  }
}

/** Lets the admin of this page know the singles, each with stored content; a save of any is refused. `system` adds one with the block editor among the System tabs, `settingsBlocks` gives the settings the block editor. */
export async function declareSingles(page: Page, { system = false, settingsBlocks = false } = {}): Promise<void> {
  await page.route(/\/api\/admin\/schema(\?|$)/, async (route) => {
    const answer = await route.fetch()
    const schema: unknown = await answer.json()
    if (!isRecord(schema) || !Array.isArray(schema.collections)) return route.fulfill({ response: answer })
    const collections: unknown[] = schema.collections
    const pages: unknown = collections.find((entry) => isRecord(entry) && entry.name === 'pages')
    if (!isRecord(pages)) return route.fulfill({ response: answer })
    const own = collections.map((entry) =>
      settingsBlocks && isRecord(entry) && entry.name === 'settings' ? withBlocks(entry, pages) : entry,
    )
    await route.fulfill({ response: answer, json: { ...schema, collections: [...own, ...declared(pages, system)] } })
  })
  if (settingsBlocks) {
    await page.route(
      (url) => url.pathname === '/api/settings',
      async (route) => {
        if (route.request().method() !== 'GET')
          return route.fulfill({ status: 400, json: { error: 'refused', code: 'VALIDATION', retryable: false } })
        const answer = await route.fetch()
        const stored: unknown = await answer.json()
        await route.fulfill({
          response: answer,
          json: { ...(isRecord(stored) ? stored : {}), body: STORED[SINGLES.blocks]?.body },
        })
      },
    )
  }
  for (const [name, content] of Object.entries(STORED)) {
    await page.route(
      (url) => url.pathname === `/api/${name}`,
      (route) =>
        route.request().method() === 'GET'
          ? route.fulfill({ json: { id: 'single', createdAt: 0, updatedAt: 1, ...content } })
          : route.fulfill({ status: 400, json: { error: 'refused', code: 'VALIDATION', retryable: false } }),
    )
  }
}
