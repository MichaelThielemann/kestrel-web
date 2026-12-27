import { readFileSync } from 'node:fs'
import { test as base, expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test'
import { Api, isRecord } from './api.ts'
import { ADMIN, ADMIN_STATE, BASE_URL, EDITOR_STATE, SEED_FILE } from './env.ts'
import { watchRequests } from './quiet.ts'
import type { Seed } from './seed.ts'

const SEED_KEYS = [
  'photo',
  'spare',
  'fileUsed',
  'fileUsedMany',
  'fileUsedLong',
  'fileFree',
  'fileFreeToo',
  'home',
  'about',
  'team',
  'projects',
  'news',
  'draft',
  'post',
] as const

function readJson(file: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
  if (!isRecord(parsed)) throw new Error(`${file} holds no object`)
  return parsed
}

function readSeed(): Seed {
  const parsed = readJson(SEED_FILE)
  const seed: Partial<Record<(typeof SEED_KEYS)[number], string>> = {}
  for (const key of SEED_KEYS) {
    const value = parsed[key]
    if (typeof value !== 'string') throw new Error(`the seed file has no ${key}`)
    seed[key] = value
  }
  return {
    photo: seed.photo ?? '',
    spare: seed.spare ?? '',
    fileUsed: seed.fileUsed ?? '',
    fileUsedMany: seed.fileUsedMany ?? '',
    fileUsedLong: seed.fileUsedLong ?? '',
    fileFree: seed.fileFree ?? '',
    fileFreeToo: seed.fileFreeToo ?? '',
    home: seed.home ?? '',
    about: seed.about ?? '',
    team: seed.team ?? '',
    projects: seed.projects ?? '',
    news: seed.news ?? '',
    draft: seed.draft ?? '',
    post: seed.post ?? '',
  }
}

function sessionFrom(stateFile: string, baseUrl: string): Api {
  const cookies = readJson(stateFile).cookies
  const cookie: unknown = Array.isArray(cookies)
    ? cookies.find((entry: unknown) => isRecord(entry) && entry.name === '__Host-kestrel_token')
    : undefined
  const api = new Api(baseUrl)
  api.token = isRecord(cookie) && typeof cookie.value === 'string' ? cookie.value : null
  return api
}

/** Collects the Content Security Policy violations the browser reports in the watched pages and their frames. */
export interface CspWatch {
  violations: string[]
  page: (page: Page) => void
  context: (context: BrowserContext) => void
}

/** A watch of its own, for pages that are made outside the fixtures of a test. */
export function cspWatch(): CspWatch {
  const violations: string[] = []
  const page = (target: Page): void => {
    target.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) violations.push(message.text())
    })
  }
  return { violations, page, context: (context) => context.on('page', page) }
}

/**
 * Test fixtures: the seeded ids, API clients sharing the admin's and the editor's stored sessions,
 * `freshAdminApi`, signed in for this test alone, for calls that need a recent password entry,
 * `visitor`, a request context without any session for checking what the public sees, and `csp`, which fails
 * the test when the browser reports a Content Security Policy violation in `page` or in a page of a context
 * passed to `csp.context()`.
 */
export const test = base.extend<{
  seed: Seed
  adminApi: Api
  freshAdminApi: Api
  editorApi: Api
  visitor: APIRequestContext
  csp: CspWatch
}>({
  // eslint-disable-next-line no-empty-pattern
  seed: async ({}, use) => {
    await use(readSeed())
  },
  adminApi: async ({ baseURL }, use) => {
    await use(sessionFrom(ADMIN_STATE, baseURL ?? BASE_URL))
  },
  freshAdminApi: async ({ baseURL }, use) => {
    await use(await new Api(baseURL ?? BASE_URL).login(ADMIN.username, ADMIN.password))
  },
  editorApi: async ({ baseURL }, use) => {
    await use(sessionFrom(EDITOR_STATE, baseURL ?? BASE_URL))
  },
  // eslint-disable-next-line no-empty-pattern
  csp: async ({}, use) => {
    const watch = cspWatch()
    await use(watch)
    expect(watch.violations, 'Content Security Policy violations').toEqual([])
  },
  page: async ({ page, csp }, use) => {
    csp.page(page)
    watchRequests(page)
    await use(page)
  },
  visitor: async ({ playwright, baseURL }, use) => {
    const context = await playwright.request.newContext({
      baseURL: baseURL ?? BASE_URL,
      storageState: { cookies: [], origins: [] },
    })
    await use(context)
    await context.dispose()
  },
})

export { expect }
