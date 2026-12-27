import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { Api, idOf } from './api.ts'
import { ADMIN, SITE_URL, WORK_DIR } from './env.ts'
import { startExtraServer, type ExtraServer } from './extra-server.ts'
import { expect, type CspWatch } from './fixtures.ts'
import { quiet, watchRequests } from './quiet.ts'

/** The window widths of the one-row layout of the record header, from its narrowest to the widest it is checked at. */
export const WIDTHS = [1100, 1200, 1280, 1366, 1400, 1440, 1520, 1680, 1920]
/** A title that has to be cut at every width. */
export const LONG =
  'Ein sehr langer Seitentitel, der in der Kopfzeile des Editors keinen Platz mehr hat und gekürzt werden muss'
/** The people the presence notice of the header names by default. */
export const COLLEAGUES = ['Alexandra Beispiel', 'Maximilian Muster']
const AUTHOR = { username: 'kopf-autor', password: 'kopf autor passphrase' }
const PRESENCE = /\/presence(\?.*)?$/
const PAGES_AT_ONCE = 4
const READY_MS = 30_000

/** The state an entry is brought into before its header is looked at. */
export type Kind = 'draft' | 'published' | 'review' | 'live' | 'copy' | 'offline' | 'new'
/** What to create: the state, the collection and the title. */
export interface Entry {
  kind: Kind
  type: 'pages' | 'blog'
  title: string
}

/** One entry of every kind a header differs for, created by `headerSite` in this order. */
export const ENTRIES: (Entry & { name: string })[] = [
  { name: 'a draft', kind: 'draft', type: 'pages', title: LONG },
  { name: 'a draft with a short title', kind: 'draft', type: 'pages', title: 'Kurz' },
  { name: 'a published page', kind: 'published', type: 'pages', title: LONG },
  { name: 'an entry in review', kind: 'review', type: 'blog', title: LONG },
  { name: 'a live entry', kind: 'live', type: 'blog', title: LONG },
  { name: 'a live entry with a working copy', kind: 'copy', type: 'blog', title: LONG },
  { name: 'an entry taken offline that has a working copy', kind: 'offline', type: 'blog', title: LONG },
  { name: 'a new page', kind: 'new', type: 'pages', title: '' },
]

async function transition(api: Api, type: string, id: string, name: string): Promise<void> {
  const version = await api.versionOf(`/${type}/${id}?locale=de`)
  await api.call('POST', `/admin/${type}/${id}/transitions/${name}?locale=de&expectedUpdatedAt=${String(version)}`, {})
}

/**
 * The server with working copies and a review workflow that one spec file of the record header starts on `port`:
 * `start` creates `ENTRIES` and leaves their admin paths in `paths`, `create` makes a further entry, and `signIn`
 * gives the context of a page the administrator's session and answers every presence request of the page with `present`.
 */
export function headerSite(port: number, name: string) {
  const url = `http://127.0.0.1:${port}`
  let server: ExtraServer | undefined
  let admin = new Api(url)
  let author = new Api(url)
  let made = 0
  const paths: string[] = []

  async function create({ kind, type, title }: Entry): Promise<string> {
    if (kind === 'new') return `/admin/${type}/new?locale=de`
    const slug = `kopf-${++made}`
    const id = idOf(await admin.call('POST', `/${type}`, { locale: 'de', slug, title, status: 'draft', body: [] }))
    if (kind === 'published') await transition(admin, type, id, 'publish')
    if (kind === 'review' || kind === 'live' || kind === 'copy' || kind === 'offline')
      await transition(author, type, id, 'submit')
    if (kind === 'live' || kind === 'copy' || kind === 'offline') await transition(admin, type, id, 'approve')
    if (kind === 'copy' || kind === 'offline') {
      const version = await author.versionOf(`/${type}/${id}?locale=de`)
      await author.call('PUT', `/admin/${type}/${id}/working-copy?locale=de&expectedUpdatedAt=${String(version)}`, {
        slug,
        title,
        body: [],
      })
    }
    if (kind === 'offline') await transition(admin, type, id, 'unpublish')
    return `/admin/${type}/${id}?locale=de`
  }

  return {
    url,
    paths,
    create,
    get admin(): Api {
      return admin
    },
    async start(): Promise<void> {
      server = await startExtraServer(port, join(WORK_DIR, name), {
        KESTREL_PLAYGROUND_WORKING_COPY: '1',
        KESTREL_PLAYGROUND_WORKFLOW: 'review',
        NUXT_PUBLIC_SITE_URL: SITE_URL,
      })
      admin = await new Api(url).login(ADMIN.username, ADMIN.password)
      await admin.call('POST', '/users', { ...AUTHOR, roles: ['editor'] })
      author = await new Api(url).login(AUTHOR.username, AUTHOR.password)
      for (const entry of ENTRIES) paths.push(await create(entry))
    },
    async stop(): Promise<void> {
      await server?.stop()
      server = undefined
    },
    async signIn(page: Page, present: readonly string[] = COLLEAGUES): Promise<void> {
      await page.route(PRESENCE, (route) => route.fulfill({ json: { present } }))
      await page.context().addCookies([
        {
          name: '__Host-kestrel_token',
          value: admin.token ?? '',
          domain: '127.0.0.1',
          path: '/',
          httpOnly: true,
          secure: true,
          sameSite: 'Strict',
        },
      ])
    },
  }
}

/**
 * Runs `step` once for every item, each on a new page of the context of `page`, a few of them at a time. The pages
 * are watched like `page`. A step that throws does not stop the others, and its page stays open for the screenshot.
 */
export async function onPages<T>(
  page: Page,
  csp: CspWatch,
  items: readonly T[],
  step: (own: Page, item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items]
  const failures: unknown[] = []
  await Promise.all(
    Array.from({ length: Math.min(PAGES_AT_ONCE, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
        const own = await page.context().newPage()
        csp.page(own)
        watchRequests(own)
        try {
          await step(own, item)
          await own.close()
        } catch (failure) {
          failures.push(failure)
        }
      }
    }),
  )
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1)
    throw new Error(
      failures.map((failure) => (failure instanceof Error ? failure.message : String(failure))).join('\n\n'),
    )
}

/** Loads `path` and waits until the save button, the requests and the fonts are there. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await expect(page).not.toHaveURL(/\/admin\/login/)
  await expect(page.locator('.record-actions button[type=submit]')).toBeVisible({ timeout: READY_MS })
  await quiet(page)
  await page.evaluate(() => document.fonts.ready)
}

async function header(
  page: Page,
): Promise<{ height: number; actions: string[]; overlaps: string[]; outside: number; title: number; cut: boolean }> {
  return page
    .locator('main header.admin-bar')
    .first()
    .evaluate(async (bar) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const items = Array.from(
        bar.querySelectorAll<HTMLElement>(
          '.record-actions button, .record-actions a, .record-title__back, .record-title__heading, .admin-bar__tools',
        ),
      ).filter((element) => element.getBoundingClientRect().width > 1)
      const name = (element: HTMLElement): string =>
        element.matches('[type=submit]')
          ? 'save'
          : element.matches('.editor-status-live')
            ? 'live'
            : element.matches('.editor-status')
              ? 'status'
              : element.matches('.record-actions__more')
                ? 'more'
                : (element.getAttribute('data-test') ??
                  element.getAttribute('aria-label') ??
                  element.textContent?.trim() ??
                  '')
      const overlaps: string[] = []
      items.forEach((first, index) => {
        for (const second of items.slice(index + 1)) {
          const a = first.getBoundingClientRect()
          const b = second.getBoundingClientRect()
          if (
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          )
            overlaps.push(`${name(first)} + ${name(second)}`)
        }
      })
      const title = bar.querySelector<HTMLElement>('.record-title__heading')
      return {
        height: bar.getBoundingClientRect().height,
        actions: items.filter((element) => element.closest('.record-actions') !== null).map(name),
        overlaps,
        outside: Math.floor(
          Math.max(...items.map((element) => element.getBoundingClientRect().right)) -
            bar.getBoundingClientRect().right,
        ),
        title: title?.clientWidth ?? 0,
        cut: title !== null && title.scrollWidth > title.clientWidth,
      }
    })
}

/** Reads the header until two readings 150 ms apart are equal, and returns that reading. */
export async function settled(page: Page): ReturnType<typeof header> {
  let last = ''
  let found: Awaited<ReturnType<typeof header>> | undefined
  await expect
    .poll(
      async () => {
        found = await header(page)
        const now = JSON.stringify(found)
        const same = now === last
        last = now
        return same
      },
      { intervals: [150], timeout: READY_MS },
    )
    .toBe(true)
  return found!
}

/** Checks that the settled header is one row with nothing covered or cut off, and returns the actions it shows in the bar. */
export async function oneRow(page: Page, state: string, wayToDetails = true): Promise<string[]> {
  const found = await settled(page)
  expect(found.height, `${state}: one row`).toBeLessThanOrEqual(45)
  expect(found.overlaps, `${state}: overlapping controls`).toEqual([])
  expect(found.outside, `${state}: controls beyond the bar`).toBeLessThanOrEqual(0)
  if (found.cut) expect(found.title, `${state}: room of the title`).toBeGreaterThanOrEqual(90)
  expect(found.actions, `${state}: the save button stays`).toContain('save')
  if (wayToDetails)
    expect(
      found.actions.filter((action) => action === 'status' || action === 'live'),
      `${state}: one way to the status details`,
    ).toHaveLength(1)
  return found.actions
}

/** The left edge of every button and link the actions of the settled header show, by name. */
export async function positions(page: Page): Promise<Record<string, number>> {
  await settled(page)
  return page.locator('.record-actions').evaluate((root) =>
    Object.fromEntries(
      Array.from(root.querySelectorAll<HTMLElement>('button, a'))
        .filter(
          (element) =>
            element.getBoundingClientRect().width > 1 &&
            element.closest('[inert]') === null &&
            !element.matches('.editor-status'),
        )
        .map((element) => [
          element.matches('[type=submit]')
            ? 'save'
            : (element.getAttribute('data-test') ??
              element.getAttribute('aria-label') ??
              element.textContent?.trim() ??
              ''),
          Math.round(element.getBoundingClientRect().left),
        ]),
    ),
  )
}
