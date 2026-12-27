import type { Locator, Page, Route } from '@playwright/test'
import { isRecord, type Json } from '../../support/api.ts'
import { ADMIN_STATE, VISUAL_IMAGE } from '../../support/env.ts'
import { expect, test } from '../../support/fixtures.ts'
import { gradientPng } from '../../support/png.ts'

const SETUPS = [
  { name: 'desktop-light', width: 1440, height: 900, scheme: 'light' as const },
  { name: 'desktop-dark', width: 1440, height: 900, scheme: 'dark' as const },
  { name: 'phone-light', width: 390, height: 844, scheme: 'light' as const },
  { name: 'phone-dark', width: 390, height: 844, scheme: 'dark' as const },
]

test.skip(
  process.env.KESTREL_E2E_VISUAL !== '1',
  `screenshots are compared only inside ${VISUAL_IMAGE}; run pnpm test:e2e:visual`,
)

const NAMES = ['Panorama.png', 'Portraet.png', 'Detail.png']
const COLOURS: [number, number, number][] = [
  [40, 90, 160],
  [160, 70, 90],
  [60, 140, 90],
]

interface Counts {
  done: number
  pending: number
  error: number
  failed: number
}

type Variants = Counts | null

class Stage {
  readonly page: Page
  private readonly template: Json
  private readonly posted: string[] = []
  private readonly counts = new Map<string, Variants>()
  gate: Promise<void> | null = null
  respond: (route: Route, index: number) => Promise<void>

  constructor(page: Page, template: Json) {
    this.page = page
    this.template = template
    this.respond = (route, index) => this.accept(route, index)
  }

  private idOf(index: number): string {
    return `00000000-0000-4000-8000-00000000000${String(index + 1)}`
  }

  item(index: number): Json {
    const id = this.idOf(index)
    const counts = this.counts.get(id) ?? { done: 4, pending: 0, error: 0, failed: 0 }
    return {
      ...this.template,
      id,
      filename: NAMES[index] ?? 'Datei.png',
      originalName: NAMES[index] ?? 'Datei.png',
      folder: '',
      available: true,
      variantCounts: counts,
      variants: [],
    }
  }

  setVariants(index: number, counts: Variants): void {
    if (counts !== null) this.counts.set(this.idOf(index), counts)
  }

  async accept(route: Route, index: number): Promise<void> {
    await route.fulfill({ status: 201, json: this.item(index) })
  }

  async install(): Promise<void> {
    await this.page.route('**/api/media', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback()
      const index = this.posted.length
      this.posted.push(route.request().url())
      if (this.gate !== null) await this.gate
      return this.respond(route, index)
    })
    await this.page.route(/\/api\/media\?.*ids=/, async (route) => {
      const ids = new URL(route.request().url()).searchParams.get('ids')?.split(',') ?? []
      const items = ids.map((id) => this.item(Number(id.slice(-1)) - 1))
      await route.fulfill({ json: { items, total: items.length } })
    })
  }

  async start(count: number): Promise<void> {
    await this.page.goto('/admin/media')
    const chooser = this.page.waitForEvent('filechooser')
    await this.page.getByRole('button', { name: 'Hochladen' }).click()
    await (
      await chooser
    ).setFiles(
      NAMES.slice(0, count).map((name, i) => ({
        name,
        mimeType: 'image/png',
        buffer: gradientPng(320, 200, COLOURS[i], [230, 200, 120]),
      })),
    )
    await this.page.getByRole('button', { name: /^\d+ hochladen$/ }).click()
  }

  panel() {
    return this.page.getByRole('region', { name: 'Uploads' })
  }
}

for (const setup of SETUPS) {
  test.describe(`upload panel, ${setup.name}`, () => {
    test.use({
      storageState: ADMIN_STATE,
      colorScheme: setup.scheme,
      viewport: { width: setup.width, height: setup.height },
    })

    async function stage(
      page: Page,
      adminApi: { call: (method: string, path: string) => Promise<Json> },
      seedPhoto: string,
    ): Promise<Stage> {
      const template = await adminApi.call('GET', `/media/${seedPhoto}`)
      const stagePlan = new Stage(page, isRecord(template) ? template : {})
      await stagePlan.install()
      return stagePlan
    }

    const shot = async (plan: Stage, state: string, mask: Locator[] = []): Promise<void> => {
      await expect(plan.panel()).toHaveScreenshot(`${state}-${setup.name}.png`, { mask })
    }

    test('uploading and waiting', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      let open: () => void = () => undefined
      plan.gate = new Promise((resolve) => {
        open = resolve
      })
      await plan.start(2)
      await expect(plan.panel().getByText('Wartet …')).toBeVisible()
      await shot(plan, 'uploading')
      open()
    })

    test('variants being generated', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      plan.setVariants(0, { done: 3, pending: 1, error: 0, failed: 0 })
      plan.setVariants(1, { done: 1, pending: 3, error: 0, failed: 0 })
      plan.setVariants(2, { done: 0, pending: 4, error: 0, failed: 0 })
      await plan.start(3)
      await expect(plan.panel().getByText('Varianten werden erzeugt (1 von 4)')).toBeVisible()
      await shot(plan, 'variants-generating')
    })

    test('every file done', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      await plan.start(3)
      await expect(plan.panel().getByText('Fertig: 3 von 3').first()).toBeVisible()
      await expect(plan.panel().getByRole('progressbar', { name: 'Fortschritt: Panorama.png' })).toBeVisible()
      await shot(plan, 'done')
    })

    test('one file failed, with the retry offered', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      plan.respond = async (route, index) => {
        if (index === 1)
          await route.fulfill({
            status: 500,
            json: { error: 'Der Speicher antwortet nicht', code: 'INTERNAL', retryable: true },
          })
        else await plan.accept(route, index)
      }
      await plan.start(3)
      await expect(plan.panel().getByText('Upload fehlgeschlagen').first()).toBeVisible()
      await expect(plan.panel().getByRole('button', { name: 'Alle erneut versuchen' })).toBeVisible()
      await shot(plan, 'failed', [plan.panel().locator('.ui-message-lines__technical')])
    })

    test('variants failed for a file', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      plan.setVariants(1, { done: 3, pending: 0, error: 1, failed: 0 })
      await plan.start(3)
      await expect(plan.panel().getByText('1 von 4 Varianten fehlgeschlagen')).toBeVisible()
      await shot(plan, 'variants-failed')
    })

    test('the session expired during the run', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      plan.respond = async (route, index) => {
        if (index >= 1)
          await route.fulfill({
            status: 401,
            json: { error: 'Nicht angemeldet', code: 'UNAUTHENTICATED', retryable: false },
          })
        else await plan.accept(route, index)
      }
      await plan.start(3)
      await expect(plan.panel().getByText('Anmeldung abgelaufen').first()).toBeVisible()
      await shot(plan, 'session-expired')
    })

    test('cancelled while the first file was sent', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      plan.gate = new Promise(() => undefined)
      await plan.start(2)
      await expect(plan.panel().getByText('Wartet …')).toBeVisible()
      await plan.panel().getByRole('button', { name: 'Uploads abbrechen' }).click()
      await expect(plan.panel().getByRole('button', { name: 'Uploads schließen' })).toBeVisible()
      await shot(plan, 'cancelled')
    })

    test('variants take longer than the library waits', async ({ page, seed, adminApi }) => {
      const plan = await stage(page, adminApi, seed.photo)
      plan.setVariants(0, { done: 0, pending: 4, error: 0, failed: 0 })
      await page.clock.install()
      await plan.start(1)
      await expect(plan.panel().getByText('Panorama.png')).toBeVisible()
      await expect
        .poll(
          async () => {
            await page.clock.runFor(30_000)
            return plan.panel().getByText('verzögert').count()
          },
          { timeout: 30_000, intervals: [50] },
        )
        .toBeGreaterThan(0)
      await shot(plan, 'variants-stalled')
    })
  })
}
