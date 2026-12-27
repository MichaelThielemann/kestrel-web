import type { NuxtTarget } from '@michaelthielemann/kestrel-renderer-nuxt'
import type { RenderProblem } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import { renderReportContext, type RenderedDocument } from '../../app/utils/render-report'

/** The part of the Nitro app the renderer target uses. */
export interface LocalFetcher {
  localFetch(path: string, init?: { context: Record<string, unknown> }): Promise<Response>
}

/** The app settings the renderer target reads from `useRuntimeConfig().app`. */
export interface RendererAppConfig {
  baseURL: string
  buildAssetsDir: string
  cdnURL: string
}

/** Where the given blocks sit in the stored document, by id. */
export type BlockPositions = (
  document: RenderedDocument,
  ids: readonly string[],
) => Promise<ReadonlyMap<string, string>>

async function placed(
  problems: readonly RenderProblem[],
  document: RenderedDocument | undefined,
  positions: BlockPositions | undefined,
): Promise<readonly RenderProblem[]> {
  const ids = problems.flatMap(({ id }) => (id === undefined ? [] : [id]))
  if (document === undefined || positions === undefined || ids.length === 0) return problems
  const places = await positions(document, ids).catch(() => new Map<string, string>())
  return problems.map((problem) => {
    const position = problem.id === undefined ? undefined : places.get(problem.id)
    return position === undefined ? problem : { ...problem, position }
  })
}

/**
 * The `NuxtTarget` the layer registers for `renderer-nuxt`: pages and assets are fetched through
 * Nitro's `localFetch` with the path and, for a page, the reporter of what its render leaves out, so a publish
 * renders anonymously whatever request triggered it. The render sees no hidden blocks, so `positions` gives the
 * places of failed blocks as the editor counts them.
 */
export function rendererTarget(
  nitro: LocalFetcher,
  app: RendererAppConfig,
  buildAssets: string[],
  dev: boolean,
  positions?: BlockPositions,
): NuxtTarget {
  const fetchPage = async (path: string, onProblem: (problem: RenderProblem) => void): Promise<Response> => {
    const problems: RenderProblem[] = []
    let document: RenderedDocument | undefined
    const response = await nitro.localFetch(path, {
      context: renderReportContext((problem, shown) => {
        problems.push(problem)
        document ??= shown
      }),
    })
    for (const problem of await placed(problems, document, positions)) onProblem(problem)
    return response
  }
  return {
    fetch: (path, onProblem) => (onProblem === undefined ? nitro.localFetch(path) : fetchPage(path, onProblem)),
    dev,
    baseURL: app.baseURL,
    ...(app.cdnURL ? {} : { buildAssets: { dir: app.buildAssetsDir, paths: buildAssets } }),
  }
}
