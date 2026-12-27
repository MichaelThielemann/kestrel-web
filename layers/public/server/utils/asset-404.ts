import { joinBuildAssetsPath, MEDIA_PUBLIC_PATH, MOUNT_PATH } from '#kestrel-core/mount-path'
import { DATA_FILE_PATH, INDEX_FILE_NAMES, SEARCH_INDEX_PATH } from '#kestrel-core/pipelines/delivery-names'

const FILE_PATH = /\.[a-z0-9]{1,8}$/i
const INDEX_FILES = new Set(INDEX_FILE_NAMES.map((file) => `/${file}`))
const ORIGIN_DIRECTORIES = [MOUNT_PATH, MEDIA_PUBLIC_PATH, '/.well-known']
const EXPORTED_FILES: readonly { folder: string; file: RegExp }[] = [
  { folder: SEARCH_INDEX_PATH, file: /^\/[^/]+\.json$/ },
  { folder: DATA_FILE_PATH, file: /^\/[^/]+\/[^/]+\.json$/ },
]
const NUXT_DIRECTORIES = ['/__nuxt', '/__nuxt_island', '/_ipx']

function configuredPrefixes(value: unknown): string[] {
  const entries = typeof value === 'string' ? value.split(/[\s,]+/) : Array.isArray(value) ? value : []
  const prefixes: string[] = []
  for (const entry of entries) {
    if (typeof entry !== 'string') continue
    const prefix = entry.trim().replace(/(?<!\/)\/+$/, '')
    if (prefix !== '') prefixes.push(prefix)
  }
  return prefixes
}

function under(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

function basePath(baseURL: string): string {
  return `/${baseURL}`.replace(/\/+/g, '/').replace(/\/$/, '')
}

/**
 * Whether a request path that looks like a static file (an extension, not `.html`) should answer 404 instead of
 * reaching the router and the renderer. Paths under the server's own mounts pass: `/api`, `/media` and `/.well-known`
 * at the origin root; the build assets (`buildAssetsDir`, `/_nuxt` by default), `/__nuxt`, `/__nuxt_island` and `/_ipx`
 * below `baseURL`. So do the exported index files (`/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt`), the
 * search index files (`/_search/<locale>.json`) and the data files (`/_data/<collection>/<locale>.json`) below `baseURL`, and
 * the configured `prefixes`, which are relative to `baseURL`: a comma or whitespace separated string or an array,
 * anything else counts as none. A prefix matches the path itself and everything below it.
 */
export function isMissingAsset(
  path: string,
  options: { baseURL?: string; buildAssetsDir?: string; prefixes?: unknown } = {},
): boolean {
  if (!FILE_PATH.test(path) || path.endsWith('.html') || INDEX_FILES.has(path)) return false
  const base = basePath(options.baseURL ?? '/')
  if (
    EXPORTED_FILES.some(
      ({ folder, file }) => path.startsWith(`${base}${folder}/`) && file.test(path.slice(base.length + folder.length)),
    )
  )
    return false
  const buildAssets = joinBuildAssetsPath(options.baseURL ?? '/', options.buildAssetsDir ?? '/_nuxt/')
  const directories = [...ORIGIN_DIRECTORIES, ...NUXT_DIRECTORIES.map((directory) => `${base}${directory}`)]
  if (buildAssets !== undefined) directories.push(buildAssets)
  if (directories.some((directory) => path.startsWith(`${directory}/`))) return false
  return !configuredPrefixes(options.prefixes).some((prefix) => under(path, `${base}${prefix}`))
}
