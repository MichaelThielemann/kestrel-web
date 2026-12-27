import { err, failure, ok, type Result } from '@michaelthielemann/kestrel-contracts/errors'
import { renderFailed } from '@michaelthielemann/kestrel-contracts/helpers/renderer'
import type {
  RenderAsset,
  RenderInput,
  RenderOutcome,
  RenderWithheld,
  Renderer,
  RendererError,
} from '@michaelthielemann/kestrel-contracts/renderer2'
import { nuxtTarget, type NuxtBuildAssets, type NuxtTarget } from './registry.ts'
import {
  DELIVERY_ATTRIBUTE,
  RENDER_PROBLEMS_HEADER,
  STATIC_DELIVERY,
  countedProblemsReason,
  renderProblemsReason,
  type RenderProblem,
} from './static-marker.ts'

export interface Config {
  assets: boolean
  /** Milliseconds to wait for a page or build asset, its response and its body, before the render ends with `TRANSIENT`; absent means {@link DEFAULT_FETCH_TIMEOUT_MS}. The server render itself goes on. */
  fetchTimeoutMs?: number | undefined
}

/** The fetch deadline without `fetchTimeoutMs`: just above `delivery-static`'s default `renderTimeoutSeconds` of 60. */
export const DEFAULT_FETCH_TIMEOUT_MS = 65_000

const HTML = 'text/html; charset=utf-8'

const DEV_ERROR =
  'renderer/nuxt: publishing requires a production build (nuxt build + node .output/server/index.mjs); a dev server renders Vite source URLs that do not exist as static files'

const EMPTY_MANIFEST_ERROR =
  'renderer/nuxt: the build assets manifest is empty - the Nuxt build did not run the build-assets module'

const DEV_MARKUP = /\/@vite\/client|\/@fs\/|\/@id\//

const HTML_TAG = /<html(?=[\s>])/i

const PAYLOAD_TAG = /<script\b(?:(?!\bid="__NUXT_DATA__")[^<>])*\bid="__NUXT_DATA__"[^<>]*>/

const FETCH_CONCURRENCY = 16

const TRANSIENT_STATUSES = new Set([502, 503, 504])

const TYPES: Record<string, string> = {
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
}

function typeFor(path: string): string {
  return TYPES[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
}

function withSlashes(value: string): string {
  const withLeading = value.startsWith('/') ? value : `/${value}`
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`
}

function underBase(target: NuxtTarget, path: string): string {
  const base = withSlashes(target.baseURL ?? '/')
  return `${base}${path.replace(/^\/+/, '')}`
}

class RenderTransientError extends Error {}

function ensureOk(response: Response, message: string): void {
  if (response.ok) return
  if (TRANSIENT_STATUSES.has(response.status)) throw new RenderTransientError(message)
  const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null
  throw new Error(location === null || location === '' ? message : `${message}, redirecting to ${location}`)
}

function withheldAnswer(response: Response): RenderWithheld | null {
  if (response.status === 410) return { kind: 'withheld', reason: 'gone' }
  const target = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null
  return target === null || target === '' ? null : { kind: 'withheld', reason: 'redirected', target }
}

async function fetchAndRead<T>(
  target: NuxtTarget,
  url: string,
  timeoutMs: number,
  read: (response: Response) => Promise<T>,
  onProblem?: (problem: RenderProblem) => void,
): Promise<T> {
  const reading = (async () => {
    let response: Response
    try {
      response = await (onProblem === undefined ? target.fetch(url) : target.fetch(url, onProblem))
    } catch (cause) {
      throw new RenderTransientError(`renderer/nuxt: ${url} did not respond`, { cause })
    }
    return read(response)
  })()
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new RenderTransientError(`renderer/nuxt: ${url} did not respond within ${timeoutMs} ms`)),
      timeoutMs,
    )
  })
  try {
    return await Promise.race([reading, expired])
  } finally {
    clearTimeout(timer)
  }
}

function fetchBuildAsset(target: NuxtTarget, dir: string, path: string, timeoutMs: number): Promise<RenderAsset> {
  const sitePath = `${dir}${path}`
  const url = underBase(target, sitePath)
  return fetchAndRead(target, url, timeoutMs, async (response) => {
    ensureOk(response, `renderer/nuxt: build asset ${url} responded ${response.status}`)
    const data = new Uint8Array(await response.arrayBuffer())
    const header = response.headers.get('content-type')
    return {
      path: sitePath.replace(/^\/+/, ''),
      data,
      contentType: header === null || header === '' ? typeFor(path) : header,
    }
  })
}

async function fetchAll(target: NuxtTarget, buildAssets: NuxtBuildAssets, timeoutMs: number): Promise<RenderAsset[]> {
  if (buildAssets.paths.length === 0) throw new Error(EMPTY_MANIFEST_ERROR)
  const dir = withSlashes(buildAssets.dir)
  const assets: RenderAsset[] = []
  for (let i = 0; i < buildAssets.paths.length; i += FETCH_CONCURRENCY) {
    const chunk = buildAssets.paths.slice(i, i + FETCH_CONCURRENCY)
    assets.push(...(await Promise.all(chunk.map((path) => fetchBuildAsset(target, dir, path, timeoutMs)))))
  }
  return assets
}

function checkPayload(html: string, path: string): void {
  const tag = PAYLOAD_TAG.exec(html)?.[0]
  if (tag === undefined)
    throw new Error(`renderer/nuxt: ${path} embeds no __NUXT_DATA__ payload, so it cannot hydrate on a static host`)
  if (/\bdata-ssr="false"/.test(tag))
    throw new Error(`renderer/nuxt: ${path} was not rendered on the server (ssr: false), so it cannot be exported`)
  if (/\bdata-src=/.test(tag))
    throw new Error(
      `renderer/nuxt: ${path} keeps its payload in a separate file (_payload.json, an isr or cache route rule), so it cannot hydrate on a static host`,
    )
}

function checkRenderProblems(response: Response, path: string, problems: readonly RenderProblem[]): void {
  const transient = TRANSIENT_STATUSES.has(response.status)
  if (problems.length > 0) {
    const reason = renderProblemsReason(path, problems)
    throw transient ? new RenderTransientError(reason) : new Error(reason)
  }
  if (transient) return
  const count = response.headers.get(RENDER_PROBLEMS_HEADER)
  if (count !== null && count !== '') throw new Error(countedProblemsReason(path, count))
}

function markStatic(html: string, path: string): string {
  const tag = HTML_TAG.exec(html)
  if (tag === null) throw new Error(`renderer/nuxt: ${path} has no <html> element`)
  checkPayload(html, path)
  const at = tag.index + tag[0].length
  return `${html.slice(0, at)} ${DELIVERY_ATTRIBUTE}="${STATIC_DELIVERY}"${html.slice(at)}`
}

const assetsCache = new WeakMap<NuxtTarget, Promise<RenderAsset[]>>()

function syncBuildAssets(target: NuxtTarget, buildAssets: NuxtBuildAssets, timeoutMs: number): Promise<RenderAsset[]> {
  const cached = assetsCache.get(target)
  if (cached) return cached
  const promise = fetchAll(target, buildAssets, timeoutMs)
  promise.catch(() => assetsCache.delete(target))
  assetsCache.set(target, promise)
  return promise
}

export function createRendererNuxt(config: Config, resolve: () => NuxtTarget = nuxtTarget): Renderer {
  const fetchTimeoutMs = config.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS
  return {
    formats: () => ['html'],
    async render(input: RenderInput): Promise<Result<RenderOutcome, RendererError>> {
      if (input.format !== 'html') throw new Error(`renderer/nuxt: unsupported format "${input.format}"`)
      try {
        const target = resolve()
        if (target.dev === true) throw new Error(DEV_ERROR)
        const problems: RenderProblem[] = []
        const answer = await fetchAndRead(
          target,
          underBase(target, input.path),
          fetchTimeoutMs,
          async (response) => {
            const withheld = withheldAnswer(response)
            if (withheld !== null) return withheld
            checkRenderProblems(response, input.path, problems)
            ensureOk(response, `renderer/nuxt: ${input.path} responded ${response.status}`)
            return response.text()
          },
          (problem) => problems.push(problem),
        )
        if (typeof answer !== 'string') return ok(answer)
        const html = answer
        if (DEV_MARKUP.test(html)) throw new Error(DEV_ERROR)
        const marked = markStatic(html, input.path)
        const assets =
          config.assets && target.buildAssets ? await syncBuildAssets(target, target.buildAssets, fetchTimeoutMs) : []
        return ok({
          kind: 'rendered',
          data: marked,
          contentType: HTML,
          extension: 'html',
          ...(assets.length > 0 ? { assets: assets.slice() } : {}),
        })
      } catch (cause) {
        if (cause instanceof RenderTransientError) return err(failure('TRANSIENT', cause.message, { cause }))
        return err(renderFailed(cause instanceof Error ? cause.message : String(cause), cause))
      }
    },
  }
}
