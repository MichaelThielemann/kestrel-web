import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, toNodeListener } from 'h3'
import { describe, expect, it } from 'vitest'
import { binaryResult, type Kestrel, type Route, type RunResult } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { INDEX_FILE_NAMES as EXPORTED_NAMES, INDEX_FILE_TYPES } from '@michaelthielemann/kestrel-delivery-static/impl'
import { INDEX_FILE_NAMES } from '../../pipelines/delivery-names'
import { createIndexFileHandler, INDEX_FILE_INLINE_TYPES, indexFileRoutes } from './index-files'

function route(over: Partial<Route>): Route {
  return { method: 'GET', segments: [], pipeline: 'unused', ...over }
}

describe('indexFileRoutes', () => {
  it('keeps the GET and HEAD routes of the four index files at the site root', () => {
    const routes = [
      route({ segments: ['sitemap.xml'], pipeline: 'serveSitemapXml' }),
      route({ segments: ['robots.txt'], pipeline: 'serveRobotsTxt' }),
      route({ segments: ['llms.txt'], pipeline: 'serveLlmsTxt' }),
      route({ segments: ['llms-full.txt'], pipeline: 'serveLlmsFullTxt' }),
      route({ method: 'HEAD', segments: ['robots.txt'], pipeline: 'serveRobotsTxt' }),
    ]
    expect(indexFileRoutes(routes).map((r) => `${r.method} ${r.pipeline}`)).toEqual([
      'GET serveSitemapXml',
      'GET serveRobotsTxt',
      'GET serveLlmsTxt',
      'GET serveLlmsFullTxt',
      'HEAD serveRobotsTxt',
    ])
  })

  it('keeps the routes of the search index files', () => {
    const routes = [
      route({ segments: ['_search', ':file'], pipeline: 'serveSearchIndex' }),
      route({ method: 'HEAD', segments: ['_search', ':file'], pipeline: 'serveSearchIndex' }),
      route({ method: 'POST', segments: ['_search', ':file'], pipeline: 'write' }),
    ]
    expect(indexFileRoutes(routes).map((r) => `${r.method} ${r.pipeline}`)).toEqual([
      'GET serveSearchIndex',
      'HEAD serveSearchIndex',
    ])
  })

  it('keeps the routes of the data files, and no other depth', () => {
    const routes = [
      route({ segments: ['_data', ':collection', ':file'], pipeline: 'serveData' }),
      route({ method: 'HEAD', segments: ['_data', ':collection', ':file'], pipeline: 'serveData' }),
      route({ segments: ['_data', ':file'], pipeline: 'shallow' }),
      route({ method: 'PUT', segments: ['_data', ':collection', ':file'], pipeline: 'write' }),
    ]
    expect(indexFileRoutes(routes).map((r) => `${r.method} ${r.pipeline}`)).toEqual(['GET serveData', 'HEAD serveData'])
  })

  it('drops every other route, a nested or differently cased file name and a write to an index path among them', () => {
    const routes = [
      route({ segments: ['media', ':id', ':name'], pipeline: 'serveMediaFile' }),
      route({ segments: ['site', 'robots.txt'], pipeline: 'nested' }),
      route({ segments: ['Sitemap.xml'], pipeline: 'cased' }),
      route({ segments: [':file'], pipeline: 'anyFile' }),
      route({ method: 'POST', segments: ['robots.txt'], pipeline: 'write' }),
      route({ segments: ['me'], pipeline: 'me' }),
    ]
    expect(indexFileRoutes(routes)).toEqual([])
  })
})

describe('the index file names and types', () => {
  it('are the files delivery-static exports and reads back', () => {
    expect([...INDEX_FILE_NAMES].sort()).toEqual([...EXPORTED_NAMES].sort())
  })

  it('serve the search index files inline', () => {
    expect(INDEX_FILE_INLINE_TYPES).toContain('application/json')
  })

  it('serve every exported content type inline', () => {
    for (const name of EXPORTED_NAMES) {
      const mediaType = INDEX_FILE_TYPES[name].split(';')[0]?.trim()
      expect(INDEX_FILE_INLINE_TYPES, name).toContain(mediaType)
    }
  })
})

describe('the search index and the data files below a base path', () => {
  const kestrel: Pick<Kestrel, 'run' | 'triggers'> = {
    run: (pipeline) =>
      Promise.resolve(
        boundaryCast<RunResult>(
          {
            runId: '00000000-0000-4000-8000-000000000000',
            status: 200,
            result: binaryResult(new TextEncoder().encode(pipeline), 'application/json; charset=utf-8', 'de.json'),
          },
          'host',
        ),
      ),
    triggers: {
      http: [
        route({ segments: ['_search', ':file'], pipeline: 'serveSearchIndex' }),
        route({ segments: ['_data', ':collection', ':file'], pipeline: 'serveData' }),
        route({ segments: ['llms.txt'], pipeline: 'serveLlmsTxt' }),
      ],
      events: [],
      crons: [],
    },
  }

  async function statuses(baseURL: string, paths: string[]): Promise<number[]> {
    const app = createApp()
    app.use(
      createIndexFileHandler(
        kestrel,
        { trustProxy: false, proxyHops: 1, trustedHeader: '', trustedProxies: [] },
        undefined,
        baseURL,
      ),
    )
    const server = createServer(toNodeListener(app))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const base = `http://127.0.0.1:${boundaryCast<AddressInfo>(server.address(), 'host').port}`
    try {
      return await Promise.all(paths.map(async (path) => (await fetch(`${base}${path}`)).status))
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  }

  it('are answered where the site asks for them, and at the root without one', async () => {
    expect(
      await statuses('/site/', ['/site/_search/de.json', '/elsewhere/_search/de.json', '/llms.txt', '/site/llms.txt']),
    ).toEqual([200, 404, 200, 404])
    expect(await statuses('/', ['/_search/de.json', '/llms.txt'])).toEqual([200, 200])
    expect(
      await statuses('/site/', ['/site/_data/team/de.json', '/elsewhere/_data/team/de.json', '/_data/team/de.json']),
    ).toEqual([200, 404, 200])
    expect(await statuses('/', ['/_data/team/de.2.json'])).toEqual([200])
  })
})
