import { routePattern, type Kestrel, type Logger, type Route } from '@michaelthielemann/kestrel'
import { createKestrelHandler } from '@michaelthielemann/kestrel-h3'
import { eventHandler, type EventHandler } from 'h3'
import {
  DATA_FILE_PATH,
  DATA_FILE_ROUTE,
  INDEX_FILE_NAMES,
  indexFileRoute,
  SEARCH_INDEX_PATH,
  SEARCH_INDEX_ROUTE,
} from '../../pipelines/delivery-names'
import { clientIpOptions, type ClientAddressPolicy } from './ip-allowlist'
import { withHeadRoutes } from './public-media'

const GET_PATTERNS = [
  ...INDEX_FILE_NAMES.map(indexFileRoute),
  ...[SEARCH_INDEX_ROUTE, DATA_FILE_ROUTE].map((pattern) => pattern.replace(/:[^/]+/g, ':')),
]
const SERVED_PATTERNS = new Set<string>([
  ...GET_PATTERNS,
  ...GET_PATTERNS.map((pattern) => pattern.replace(/^GET /, 'HEAD ')),
])

/** The media types of the exported index files, which the site root answers inline rather than as attachments. */
export const INDEX_FILE_INLINE_TYPES: readonly string[] = ['application/xml', 'text/plain', 'application/json']

/** The trigger-table routes that answer `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt`, `/_search/:file` and `/_data/:collection/:file` on the site root, `GET` and `HEAD`. */
export function indexFileRoutes(routes: readonly Route[]): Route[] {
  return routes.filter((route) => SERVED_PATTERNS.has(routePattern(route)))
}

/**
 * The handler behind the index files on the site root: it runs only `indexFileRoutes` (with a `HEAD` twin of each
 * `GET`), and answers the bytes and content type of the last export, or 404 for a file the export has not written.
 * The search index files and the data files are answered below `baseURL`, where the site asks for them; the others at the root. With
 * `logger`, it writes one `http` line per request.
 */
export function createIndexFileHandler(
  kestrel: Pick<Kestrel, 'run' | 'triggers'>,
  policy: ClientAddressPolicy,
  logger?: Logger,
  baseURL = '/',
): EventHandler {
  const served = (mountPath: string): EventHandler =>
    createKestrelHandler(
      {
        run: kestrel.run.bind(kestrel),
        triggers: { http: indexFileRoutes(withHeadRoutes(kestrel.triggers.http)), events: [], crons: [] },
      },
      {
        mountPath,
        inlineTypes: INDEX_FILE_INLINE_TYPES,
        ...clientIpOptions(policy),
        ...(logger === undefined ? {} : { logger }),
      },
    )
  const atRoot = served('')
  const base = baseURL.replace(/(?<!\/)\/+$/, '')
  if (base === '') return atRoot
  const below = served(base)
  const prefixes = [SEARCH_INDEX_PATH, DATA_FILE_PATH].map((path) => `${base}${path}/`)
  return eventHandler(async (event) => {
    const requested = event.node.req.originalUrl ?? event.path
    const handler = prefixes.some((prefix) => requested.startsWith(prefix)) ? below : atRoot
    const response: unknown = await handler(event)
    return response
  })
}
