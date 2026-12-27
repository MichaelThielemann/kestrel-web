import { expect, test } from '../../support/fixtures.ts'

const ADMIN_HEADERS = {
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
}

const ADMIN_CSP =
  /^script-src 'nonce-([A-Za-z0-9+/]{22}==)' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'$/

for (const path of [
  '/admin',
  '/admin/',
  '/admin/login',
  '/admin/pages',
  '/Admin/login',
  '/ADMIN/pages',
  '/%61dmin/login',
  '/admin%2Flogin',
]) {
  test(`${path} answers with the framing, referrer, sniffing and permissions headers`, async ({ visitor }) => {
    const response = await visitor.get(path)
    expect(response.status()).toBe(200)
    expect(response.headers()).toMatchObject(ADMIN_HEADERS)
  })

  test(`${path} must not be cached`, async ({ visitor }) => {
    expect((await visitor.get(path)).headers()['cache-control']).toBe('no-store')
  })

  test(`${path} answers with a nonce policy whose nonce every script of the shell carries`, async ({ visitor }) => {
    const first = await visitor.get(path)
    const second = await visitor.get(path)
    const nonces = [first, second].map(
      (response) => ADMIN_CSP.exec(response.headers()['content-security-policy'] ?? '')?.[1],
    )
    expect(nonces[0]).toBeDefined()
    expect(nonces[1]).toBeDefined()
    expect(nonces[0]).not.toBe(nonces[1])

    const scripts = (await first.text()).match(/<script[\s>][^>]*>/g) ?? []
    expect(scripts.length).toBeGreaterThan(0)
    for (const script of scripts) expect(script, script).toContain(` nonce="${nonces[0]}"`)
  })
}

for (const path of ['/', '/en', '/_preview/anything']) {
  test(`${path} does not carry the admin headers`, async ({ visitor }) => {
    const response = await visitor.get(path)
    for (const name of Object.keys(ADMIN_HEADERS).filter((header) => header !== 'x-content-type-options'))
      expect(response.headers()[name], name).toBeUndefined()
    expect(response.headers()['content-security-policy']).toBeUndefined()
    expect(response.headers()['content-security-policy-report-only']).toBeUndefined()
  })
}

test('a Content Security Policy violation in a watched page reaches the fixture that fails the test', async ({
  browser,
  baseURL,
  csp,
}) => {
  const context = await browser.newContext({ baseURL })
  csp.context(context)
  const page = await context.newPage()
  await page.goto('/admin/login')
  await page.evaluate(() =>
    document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="document.title = \'ran\'">'),
  )
  await expect.poll(() => csp.violations.length).toBe(1)
  expect(csp.violations[0]).toContain('inline event handler')
  expect(await page.title()).not.toBe('ran')
  csp.violations.length = 0
  await context.close()
})

for (const path of ['/', '/admin/login', '/api/ready', '/missing-page']) {
  test(`${path} carries a one-year Strict-Transport-Security while NUXT_KESTREL_HSTS_MAX_AGE is unset and the session cookie is Secure`, async ({
    visitor,
  }) => {
    expect((await visitor.get(path)).headers()['strict-transport-security']).toBe('max-age=31536000')
  })
}

test('every kind of answer is marked nosniff and none names the framework', async ({ visitor }) => {
  const page = await visitor.get('/')
  const asset = /(?:src|href)="(\/_nuxt\/[^"]+\.(?:js|css))"/.exec(await page.text())?.[1]
  expect(asset).toBeDefined()
  for (const path of ['/', '/en', '/admin/login', asset ?? '', '/api/ready', '/missing-page']) {
    const headers = (await visitor.get(path)).headers()
    expect(headers['x-content-type-options'], path).toBe('nosniff')
    expect(headers['x-powered-by'], path).toBeUndefined()
  }
})
