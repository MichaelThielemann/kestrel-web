import { join } from 'node:path'
import { Api } from '../../support/api.ts'
import { ADMIN, EXTRA_PORTS, WORK_DIR } from '../../support/env.ts'
import { startExtraServer, type ExtraServer } from '../../support/extra-server.ts'
import { expect, test } from '../../support/fixtures.ts'

const SITE_CSP_URL = `http://127.0.0.1:${EXTRA_PORTS.siteCsp}`
const POLICY = "default-src 'self'; img-src 'self' data:; report-uri /csp-reports"
let server: ExtraServer | undefined

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = await startExtraServer(EXTRA_PORTS.siteCsp, join(WORK_DIR, 'site-csp'), {
    NUXT_KESTREL_SITE_CSP_REPORT_ONLY: POLICY,
  })
})

test.afterAll(async () => {
  await server?.stop()
  server = undefined
})

test("with NUXT_KESTREL_SITE_CSP_REPORT_ONLY the site's pages and the preview report against the policy, and the admin keeps its own", async () => {
  const admin = await new Api(SITE_CSP_URL).login(ADMIN.username, ADMIN.password)
  await admin.call('POST', '/pages', {
    locale: 'de',
    slug: 'berichtet',
    title: 'Berichtet',
    status: 'published',
    body: [{ id: 'b1', type: 'prose', props: { body: '<p>Text</p>' } }],
  })
  await expect.poll(async () => (await fetch(`${SITE_CSP_URL}/berichtet`)).status).toBe(200)

  for (const path of ['/berichtet', '/_preview/anything']) {
    const response = await fetch(`${SITE_CSP_URL}${path}`)
    expect(response.headers.get('content-security-policy-report-only'), path).toBe(POLICY)
    expect(response.headers.get('content-security-policy'), path).toBeNull()
  }
  const adminPage = await fetch(`${SITE_CSP_URL}/admin/login`)
  expect(adminPage.headers.get('content-security-policy-report-only')).toBeNull()
  expect(adminPage.headers.get('content-security-policy')).toMatch(/^script-src 'nonce-/)
})
