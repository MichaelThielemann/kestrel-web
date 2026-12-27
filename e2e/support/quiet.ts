import type { Page, Request } from '@playwright/test'
import { expect } from '@playwright/test'

const SILENCE_MS = 500

interface Traffic {
  open: Set<Request>
  lastStart: number
  navigatingTo: string | null
}

const watched = new WeakMap<Page, Traffic>()

/** Records the requests of a page from now on, so that `quiet` knows which of the main frame are still open. */
export function watchRequests(page: Page): void {
  if (watched.has(page)) return
  const traffic: Traffic = { open: new Set(), lastStart: Date.now(), navigatingTo: null }
  watched.set(page, traffic)
  page.on('request', (request) => {
    traffic.lastStart = Date.now()
    if (request.serviceWorker() !== null || request.frame() !== page.mainFrame()) return
    if (request.isNavigationRequest()) traffic.navigatingTo = request.url()
    traffic.open.add(request)
  })
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame() || frame.url().split('#')[0] !== traffic.navigatingTo) return
    traffic.navigatingTo = null
    traffic.open.clear()
  })
  const done = (request: Request): void => {
    traffic.open.delete(request)
  }
  page.on('requestfinished', done).on('requestfailed', done)
}

/**
 * Waits until no request has started for 500 ms and none of the main frame is open; a request of a document
 * that has been replaced counts as done. It takes the place of Playwright's "networkidle", which can stay
 * unreached although nothing is open: a request that a frame drops while it loads again, or that the old
 * document starts while the next one is on its way, is never reported as finished or failed.
 */
export async function quiet(page: Page): Promise<void> {
  const traffic = watched.get(page)
  if (traffic === undefined) throw new Error('watchRequests(page) has to run before quiet(page)')
  await expect
    .poll(() => traffic.open.size === 0 && Date.now() - traffic.lastStart >= SILENCE_MS, {
      message: "the page's requests settle",
      timeout: 30_000,
      intervals: [100],
    })
    .toBe(true)
}
