import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { hasNginx, listen, nginxBlocks, startNginx } from '../test-setup/nginx.ts'
import { tempDir } from '../test-setup/temp-dir.ts'

const ID = '3f2a7c10-5b1e-4c55-9d0a-0c6f1f2b8a11'
const BUCKET = '/example-bucket'
const NAMES = {
  'an ASCII name': 'Protokoll-12_03.2026.pdf',
  'a Cyrillic name': '\u0444\u043e\u0442\u043e.jpg',
  'a Japanese name': '\u4f1a\u8b70.txt',
  'a name with combining marks': '\u0438\u0306\u043e\u0434.jpg',
  'a name with a space': 'a b.jpg',
  'a name with a percent sign': '100%.jpg',
  'a name with a question mark': 'a?b#c.jpg',
}
const COMPOSED = '\u0439\u043e\u0434.jpg'
const address = (...parts: string[]) => `/media/${[ID, ...parts].map((part) => encodeURIComponent(part)).join('/')}`

const OUTSIDE = [
  `/media/${ID}/../../../replica/secret.jpg`,
  `/media/${ID}/%2e%2e/%2E%2E/%2e%2e/replica/secret.jpg`,
  `/media/${ID}/..%2f..%2F..%2freplica%2fsecret.jpg`,
  `/media/${ID}/.%2e/secret.jpg`,
  `/media/${ID}/%c0%ae%c0%ae%c0%afsecret.jpg`,
  `/media/${ID}/..%5c..%5Csecret.jpg`,
  `/media/${ID}%2f..%2f..%2fother-bucket%2fsecret.jpg`,
  `/media/../media/../../other-bucket/secret.jpg`,
  `/media/${ID}/a%00.jpg`,
  `/media/${ID}/a%0d%0aX-Injected%3a%201.jpg`,
  `/media/${ID}/a%7f.jpg`,
  `/media//${ID}/%2e/secret.jpg`,
  `/media/${ID}%2fa.jpg`,
  `/media/other/../${ID}/a.jpg`,
  `/media/${ID}/./a.jpg`,
  `/%6dedia/${ID}/a.jpg`,
  '/media/',
  '/_nuxt/..%2f..%2freplica%2fsecret.jpg',
  '/replica/secret.jpg',
  '/../other-bucket/secret.jpg',
]

function documented(heading: string, change: (block: string) => string): { http: string; server: string } {
  const block = change(nginxBlocks('deployment.md', heading)[0] ?? '')
  const at = block.indexOf('server {\n')
  const server = block
    .slice(at + 'server {\n'.length, block.lastIndexOf('}'))
    .replace(/^ {2}(?:listen|server_name|ssl_\w+) .*;\n/gm, '')
  return { http: `limit_req_zone $binary_remote_addr zone=api:1m rate=5r/s;\n${block.slice(0, at)}`, server }
}

describe('media behind the documented nginx configurations', () => {
  async function bucket(names: readonly string[]) {
    const dir = tempDir('kestrel-nginx-media-')
    const asked: string[] = []
    const objects = new Map(names.map((name) => [`${BUCKET}/site/media/${ID}/${name}`, name]))
    objects.set(`${BUCKET}/site/media/${ID}/variants/${names[0] ?? ''}`, 'variant')
    objects.set(`${BUCKET}/site/about/index.html`, 'about')
    const app = await listen((_incoming, response) => {
      response.writeHead(404).end('app')
    })
    const port = await listen((incoming, response) => {
      asked.push(incoming.url ?? '')
      const found = objects.get(decodeURIComponent(incoming.url ?? ''))
      response
        .writeHead(found === undefined ? 404 : 200, { 'content-type': 'application/octet-stream' })
        .end(found ?? '<Error/>')
    })
    writeFileSync(join(dir, '404.html'), 'not found')
    const { http, server } = documented('Serve the static export from an S3 bucket', (block) =>
      block
        .replace('https://s3.example.net/example-bucket', `http://127.0.0.1:${port}${BUCKET}`)
        .replace('/etc/ssl/certs/ca-certificates.crt', join(dir, 'none.crt'))
        .replace('/srv/mysite/errors', dir)
        .replaceAll('127.0.0.1:8080', `127.0.0.1:${app}`),
    )
    const visit = await startNginx(dir, http, server.replace(/^ {2}proxy_ssl_\w+ .*;\n/gm, ''))
    asked.length = 0
    return { visit, asked }
  }

  it.skipIf(!hasNginx).each(Object.entries(NAMES))(
    'a bucket gets the address of %s as the visitor sent it',
    async (_what, name) => {
      const { visit, asked } = await bucket([name])

      const original = await visit(address(name))
      const variant = await visit(address('variants', name))

      expect([original.status, original.body, original.headers['cache-control']]).toEqual([
        200,
        name,
        'public, max-age=31536000, immutable',
      ])
      expect([variant.status, variant.body, variant.headers['cache-control']]).toEqual([200, 'variant', 'no-cache'])
      expect(asked).toEqual([`${BUCKET}/site${address(name)}`, `${BUCKET}/site${address('variants', name)}`])
    },
  )

  it.skipIf(!hasNginx)('a bucket gets neither the query of a visitor nor a name in another spelling', async () => {
    const decomposed = NAMES['a name with combining marks']
    const { visit, asked } = await bucket([decomposed])

    expect((await visit(`${address(decomposed)}?versionId=1&x=/../y`)).body).toBe(decomposed)
    expect((await visit(address(COMPOSED))).status).toBe(404)
    expect((await visit('/about?x=1')).body).toBe('about')
    expect(asked).toEqual([
      `${BUCKET}/site${address(decomposed)}`,
      `${BUCKET}/site${address(COMPOSED)}`,
      `${BUCKET}/site/about/index.html`,
    ])
  })

  it.skipIf(!hasNginx)('a bucket is never asked for anything outside the media', async () => {
    const { visit, asked } = await bucket([])

    const answers = []
    for (const path of OUTSIDE) answers.push([path, (await visit(path)).status])

    expect(answers.filter(([, status]) => status !== 404 && status !== 400)).toEqual([])
    expect(asked.filter((path) => !/^\/example-bucket\/site\/(?:[A-Za-z0-9_-]+\/)*index\.html$/.test(path))).toEqual([])
  })

  it.skipIf(!hasNginx)('a folder serves every name and nothing outside of it', async () => {
    const dir = tempDir('kestrel-nginx-media-')
    const site = join(dir, 'blobs/site')
    const store = (path: string, text: string) => {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, text)
    }
    for (const name of Object.values(NAMES)) store(join(site, 'media', ID, name), name)
    store(join(dir, 'blobs/replica/secret.jpg'), 'secret')
    store(join(dir, 'blobs/secret.jpg'), 'secret')
    store(join(dir, 'public/404.html'), 'not found')
    const { http, server } = documented('Serve the static export', (block) =>
      block
        .replaceAll('/srv/mysite/data/blobs/site', site)
        .replaceAll('/srv/mysite/output/public', join(dir, 'public')),
    )
    const visit = await startNginx(dir, http, server)

    const served = []
    for (const name of Object.values(NAMES)) {
      const { status, body, headers } = await visit(address(name))
      served.push([status, body, headers['cache-control']])
    }
    expect(served).toEqual(Object.values(NAMES).map((name) => [200, name, 'public, max-age=31536000, immutable']))
    const answers = []
    for (const path of OUTSIDE) answers.push([path, await visit(path)] as const)
    expect(
      answers.filter(([, { status, body }]) => status === 200 || body.includes('secret')).map(([path]) => path),
    ).toEqual([])
  })
})
