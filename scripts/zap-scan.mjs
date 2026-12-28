#!/usr/bin/env node
import { Buffer } from 'node:buffer'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { clearInterval, setInterval } from 'node:timers'
import { join, resolve } from 'node:path'
import { apiAnswers, attackRules, describeAnswers, describeRules, endOf, withStoredIds } from './scan-coverage.ts'
import { ADMIN, PORT_RANGE, ROOT, buildPlayground, fail, pickPorts, signIn, startTarget } from './scan-target.mjs'

const ZAP_IMAGE = 'ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c'
const RISKS = ['Informational', 'Low', 'Medium', 'High']
const EXCLUDED = [
  '.*/api/logout',
  '.*/api/me/password',
  '.*/api/me/confirm-password',
  '.*/api/users/.+',
  '.*/api/admin/users/.+',
  '.*/api/admin/replication/restore',
]
const FALSE_POSITIVE = '0'
const REAUTHENTICATE_MS = 120_000
const SERVER_ENV = {
  KESTREL_STEP_LOG: 'errors',
  KESTREL_PLAYGROUND_TRANSFER: '1',
  KESTREL_PLAYGROUND_LAST_WRITE_WINS: '1',
}
const PUBLIC_PAGES = '/(?!admin(?:[/?#]|$)|api(?:[/?#]|$)).*'
const ADMIN_PAGES = '/admin(?:[/?#].*)?'
const ADMIN_POLICY =
  "script-src 'nonce-[^' ]+' 'strict-dynamic' 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
const ACCEPTED = [
  { rule: '10038-1', name: 'no Content-Security-Policy on a public page', path: PUBLIC_PAGES },
  { rule: '10020-1', name: 'no framing header on a public page', path: PUBLIC_PAGES },
  { rule: '10055-4', name: 'admin policy without source lists', path: ADMIN_PAGES, evidence: ADMIN_POLICY },
  { rule: '10055-6', name: 'admin policy without style-src', path: ADMIN_PAGES, evidence: ADMIN_POLICY },
  { rule: '10055-13', name: 'admin policy without form-action', path: ADMIN_PAGES, evidence: ADMIN_POLICY },
]

const USAGE = `Scans a production build of the playground with OWASP ZAP: the public site without a session and the
admin and its API signed in as the seeded administrator. Only 127.0.0.1 is ever scanned.

  node scripts/zap-scan.mjs [--out <dir>] [--active] [--minutes <n>] [--skip-build] [--runtime podman|docker] [--port <n>]

  --out <dir>      where reports go (default ./zap-report); summary.json lists every alert of both scans
  --active         add an active scan to both scans (default: spider, ajax spider and passive scan)
  --minutes <n>    time limit of each spider and each active scan (default 3)
  --skip-build     reuse playground/.output from an earlier build
  --runtime <r>    container runtime (default: podman, else docker); host networking is required
  --port <n>       port (from ${PORT_RANGE[0]} to ${PORT_RANGE[1]}) of the playground server (default: first free one from ${PORT_RANGE[0]} to ${PORT_RANGE[1]})
`

function parseArgs(argv) {
  const args = { out: resolve('zap-report'), active: false, minutes: 3, skipBuild: false, runtime: null, port: null }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--out') args.out = resolve(argv[++i] ?? '')
    else if (arg === '--active') args.active = true
    else if (arg === '--minutes') args.minutes = Number(argv[++i])
    else if (arg === '--skip-build') args.skipBuild = true
    else if (arg === '--runtime') args.runtime = argv[++i] ?? null
    else if (arg === '--port') args.port = Number(argv[++i])
    else if (arg === '--help' || arg === '-h') {
      console.log(USAGE)
      process.exit(0)
    } else fail(`unknown argument ${arg}\n\n${USAGE}`)
  }
  if (!Number.isInteger(args.minutes) || args.minutes < 1) fail('--minutes needs a whole number of at least 1')
  if (args.port !== null && (!Number.isInteger(args.port) || args.port < PORT_RANGE[0] || args.port > PORT_RANGE[1]))
    fail(`--port must be a whole number from ${PORT_RANGE[0]} to ${PORT_RANGE[1]}`)
  return args
}

function log(message) {
  console.log(`[zap-scan] ${message}`)
}

function sh(cmd, args, options = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', ...options })
}

function pickRuntime(wanted) {
  const candidates = wanted === null ? ['podman', 'docker'] : [wanted]
  const found = candidates.find((name) => sh(name, ['--version']).status === 0)
  if (found === undefined) fail(`no container runtime found (tried ${candidates.join(', ')}); install podman or docker`)
  return found
}

function quote(text) {
  return JSON.stringify(text)
}

function filterLines(target) {
  const origin = target.replaceAll('.', '\\.')
  return [
    '  - type: alertFilter',
    '    parameters:',
    '      deleteGlobalAlerts: true',
    '    alertFilters:',
    ...ACCEPTED.flatMap(({ rule, name, path, evidence }) => [
      `      - ruleId: ${quote(rule)}`,
      `        ruleName: ${quote(name)}`,
      '        newRisk: "False Positive"',
      `        url: ${quote(`^${origin}${path}$`)}`,
      '        urlRegex: true',
      ...(evidence === undefined ? [] : [`        evidence: ${quote(evidence)}`, '        evidenceRegex: true']),
    ]),
  ]
}

function requestLines({ url, method = 'GET', type, body, code }) {
  return [
    `      - url: ${quote(url)}`,
    `        method: ${method}`,
    ...(type === undefined ? [] : ['        headers:', `          - ${quote(`Content-Type: ${type}`)}`]),
    ...(body === undefined ? [] : [`        data: ${quote(body)}`]),
    ...(code === undefined ? [] : [`        responseCode: ${code}`]),
  ]
}

function planYaml({ name, target, token, active, minutes, requests }) {
  const lines = [
    'env:',
    '  contexts:',
    '    - name: site',
    '      urls:',
    `        - ${quote(`${target}/`)}`,
    '      includePaths:',
    `        - ${quote(`${target}/.*`)}`,
    '      excludePaths:',
    ...EXCLUDED.map((path) => `        - ${quote(`${target}${path}`)}`),
    '  parameters:',
    '    failOnError: true',
    '    failOnWarning: false',
    '    progressToStdout: true',
    'jobs:',
    ...filterLines(target),
  ]
  if (token !== null) {
    lines.push(
      '  - type: replacer',
      '    parameters:',
      '      deleteAllRules: true',
      '    rules:',
      '      - description: session as bearer token',
      '        matchType: req_header',
      '        matchString: Authorization',
      '        matchRegex: false',
      `        replacementString: ${quote(`Bearer ${token}`)}`,
      '      - description: session as cookie',
      '        matchType: req_header',
      '        matchString: Cookie',
      '        matchRegex: false',
      `        replacementString: ${quote(`__Host-kestrel_token=${token}`)}`,
    )
  }
  lines.push('  - type: requestor', '    requests:', ...requests.flatMap(requestLines))
  if (token !== null)
    lines.push(
      '  - type: openapi',
      '    parameters:',
      '      apiFile: /zap/plan/openapi.json',
      `      targetUrl: ${quote(target)}`,
      '      context: site',
    )
  lines.push('  - type: spider', '    parameters:', '      context: site', `      maxDuration: ${minutes}`)
  lines.push(
    '  - type: spiderAjax',
    '    parameters:',
    '      context: site',
    '      browserId: firefox-headless',
    `      maxDuration: ${minutes}`,
  )
  lines.push('  - type: passiveScan-wait', '    parameters:', '      maxDuration: 5')
  if (active)
    lines.push(
      '  - type: activeScan',
      '    parameters:',
      '      context: site',
      '      threadPerHost: 8',
      `      maxScanDurationInMins: ${minutes}`,
      `      maxRuleDurationInMins: ${Math.max(1, Math.ceil(minutes / 5))}`,
    )
  if (token !== null)
    lines.push(
      '  - type: requestor',
      '    requests:',
      `      - url: ${quote(`${target}/api/me`)}`,
      '        method: GET',
      '        responseCode: 200',
      `      - url: ${quote(`${target}/api/users`)}`,
      '        method: GET',
      '        responseCode: 200',
    )
  for (const template of ['traditional-json', 'traditional-html']) {
    lines.push(
      '  - type: report',
      '    parameters:',
      `      template: ${template}`,
      '      reportDir: /zap/wrk',
      `      reportFile: ${name}`,
      `      reportTitle: ${quote(`Kestrel web playground, ${name}`)}`,
      '    risks: [info, low, medium, high]',
      '    confidences: [falsepositive, low, medium, high, confirmed]',
    )
  }
  return `${lines.join('\n')}\n`
}

async function runZap({ runtime, name, plan, token, outDir, planDir, proxyPort }) {
  writeFileSync(join(planDir, `${name}.yaml`), plan)
  const home = join(planDir, '..', `home-${name}`)
  mkdirSync(home)
  const uid = process.getuid?.() ?? 1000
  const gid = process.getgid?.() ?? 1000
  const args = [
    'run',
    '--rm',
    '--pids-limit',
    '-1',
    '--network',
    'host',
    '--user',
    `${uid}:${gid}`,
    ...(runtime === 'podman' ? ['--userns', 'keep-id'] : []),
    '-v',
    `${outDir}:/zap/wrk:rw,Z`,
    '-v',
    `${planDir}:/zap/plan:ro,Z`,
    '-v',
    `${home}:/zap/home:rw,Z`,
    ZAP_IMAGE,
    'zap.sh',
    '-cmd',
    '-silent',
    '-port',
    String(proxyPort),
    '-dir',
    '/zap/home',
    '-autorun',
    `/zap/plan/${name}.yaml`,
  ]
  log(`${name}: scanning`)
  const started = Date.now()
  const child = spawn(runtime, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  const end = () => child.kill()
  process.once('exit', end)
  const chunks = []
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => chunks.push(chunk))
  const status = await new Promise((done) => {
    child.once('error', () => done(1))
    child.once('close', done)
  })
  process.off('exit', end)
  const raw = Buffer.concat(chunks).toString('utf8')
  const output = token === null ? raw : raw.split(token).join('<token>')
  writeFileSync(join(outDir, `${name}.log`), output)
  const mismatch = output.split('\n').find((line) => line.startsWith('Difference in response code values'))
  if (mismatch !== undefined) log(`${name}: ${mismatch}`)
  return {
    status: (status === 0 || status === 2) && mismatch === undefined ? 0 : status || 1,
    seconds: Math.round((Date.now() - started) / 1000),
    zapLog: existsSync(join(home, 'zap.log')) ? readFileSync(join(home, 'zap.log'), 'utf8') : '',
  }
}

function summarize(file) {
  const report = JSON.parse(readFileSync(file, 'utf8'))
  const found = []
  const accepted = []
  for (const site of report.site ?? []) {
    for (const alert of site.alerts ?? []) {
      const isAccepted =
        alert.confidence === FALSE_POSITIVE && ACCEPTED.some((entry) => entry.rule === String(alert.alertRef))
      const list = isAccepted ? accepted : found
      list.push({
        pluginId: String(alert.pluginid),
        alertRef: String(alert.alertRef ?? alert.pluginid),
        name: alert.name,
        risk: RISKS[Number(alert.riskcode)] ?? 'Unknown',
        riskCode: Number(alert.riskcode),
        confidence: alert.confidence,
        count: Number(alert.count) || (alert.instances ?? []).length,
        uris: [...new Set((alert.instances ?? []).map((instance) => `${instance.method} ${instance.uri}`))].slice(
          0,
          10,
        ),
      })
    }
  }
  const order = (a, b) => b.riskCode - a.riskCode || a.name.localeCompare(b.name)
  return { zapVersion: report['@version'] ?? null, alerts: found.sort(order), accepted: accepted.sort(order) }
}

function gitInfo() {
  const head = sh('git', ['rev-parse', 'HEAD'], { cwd: ROOT })
  const status = sh('git', ['status', '--porcelain'], { cwd: ROOT })
  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
  return {
    commit: head.status === 0 ? head.stdout.trim() : null,
    dirty: status.status !== 0 || status.stdout.trim() !== '',
    version,
  }
}

function apiRequests(target, seed) {
  const paths = [
    '/api/ready',
    '/api/me',
    '/api/pages',
    '/api/blog',
    '/api/media',
    '/api/settings',
    '/api/users/roles',
    '/api/users',
    '/api/redirects',
    '/api/admin/pages/tree',
    '/api/admin/pages/trash',
    '/api/media/trash',
    '/api/media/folders',
    '/api/me/sessions',
    '/api/admin/references/broken',
    '/api/admin/links/broken',
    '/api/admin/insights/stats',
    '/api/admin/events/delivery',
    '/api/admin/schema',
    '/api/limits',
    '/api/admin/publish-status/pages',
    '/api/content-model',
    `/api/pages/${seed.home}`,
    `/api/pages/${seed.about}`,
    `/api/pages/${seed.draft}`,
    `/api/blog/${seed.post}`,
    `/api/media/${seed.photo}`,
    `/api/media/${seed.fileFree}`,
  ]
  return paths.map((path) => ({
    url: `${target}${path}`,
    code: path === '/api/me' || path === '/api/users' ? 200 : undefined,
  }))
}

const FORM_BOUNDARY = '----scan-form'

function uploadBody(filename) {
  const field = (name, value) =>
    `--${FORM_BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`
  return [
    field('folder', 'scan'),
    field('provenance', 'human'),
    `--${FORM_BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\n`,
    'Content-Type: image/svg+xml\r\n\r\n',
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><title>Scan</title><rect width="9" height="9"/></svg>',
    `\r\n--${FORM_BOUNDARY}--\r\n`,
  ].join('')
}

async function apiCall(target, token, method, path, body) {
  const response = await fetch(`${target}/api${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

async function writeRequests(target, token, seed) {
  const block = { id: 's1', type: 'prose', props: { body: '<p>Text <a href="/projekte">link</a></p>' } }
  const page = (slug) => ({
    locale: 'de',
    slug,
    title: 'Scan',
    status: 'draft',
    body: [block],
    seo: { title: 'Scan', description: 'A page of the scan' },
  })
  const create = async (path, body) => (await apiCall(target, token, 'POST', path, body)).id
  const changed = await create('/pages', page('scan'))
  const deleted = await create('/pages', page('scan-deleted'))
  const bulk = await apiCall(target, token, 'POST', '/pages', page('scan-bulk'))
  const post = await create('/blog', page('scan'))
  const member = await create('/team', { name: 'Scan', role: 'Scan', status: 'draft', locale: 'de' })
  const revision = (await apiCall(target, token, 'GET', `/admin/pages/${changed}/revisions`)).items[0].id
  const focus = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }
  const json = [
    ['POST', '/pages', page('scan-new')],
    ['PATCH', `/pages/${changed}?locale=de`, page('scan-changed')],
    ['POST', '/admin/pages/path-preview', { slug: 'scan-path', locale: 'de', parent: null }],
    ['PATCH', `/admin/pages/${changed}/revisions/${revision}`, { label: 'Scan' }],
    ['POST', `/admin/pages/${changed}/revisions/${revision}/restore?locale=de`, {}],
    [
      'POST',
      '/admin/pages/bulk/publish',
      { requestKey: 'scan', selection: { kind: 'entries', entries: [{ id: bulk.id, updatedAt: bulk.updatedAt }] } },
    ],
    ['POST', '/blog', { ...page('scan-new'), starts: '2027-01-01', zone: 'Europe/Berlin', doors: '18:00' }],
    ['PATCH', `/blog/${post}?locale=de`, page('scan-changed')],
    ['POST', '/team', { name: 'Scan', role: 'Role', bio: '<p>Text</p>', phone: '0123', status: 'draft', locale: 'de' }],
    ['PATCH', `/team/${member}?locale=de`, { name: 'Scan', bio: '<p>Text</p>' }],
    ['POST', '/departments', { name: 'Scan', floor: 1, locale: 'de' }],
    [
      'PUT',
      '/settings',
      {
        locale: 'de',
        title: 'Site',
        description: 'Scan',
        titleSeparator: '|',
        mounts: { blog: seed.projects },
        navigation: [{ label: 'Start', link: { type: 'internal', collection: 'pages', id: seed.home } }],
      },
    ],
    ['PUT', '/redirects', { rules: [{ from: '/alt', to: '/projekte', status: '301' }] }],
    ['POST', '/admin/redirects/match', { paths: ['/alt'], rules: [{ from: '/alt', to: '/projekte', status: '301' }] }],
    ['POST', '/media/folders', { path: 'scan-folder' }],
    ['PATCH', '/media/folders/scan-folder', { path: 'scan-renamed' }],
    [
      'PATCH',
      `/media/${seed.fileFree}?locale=de`,
      {
        filename: 'scan.png',
        folder: 'scan',
        provenance: { origin: 'human', tool: 'scan' },
        locale: 'de',
        alt: 'Alternative text',
        title: 'Title',
        description: 'Description',
      },
    ],
    ['PUT', `/media/${seed.photo}/framing`, { focus }],
    ['POST', '/media/trash', { ids: [seed.fileFreeToo] }],
    ['POST', '/media/trash/restore', { ids: [seed.fileFreeToo] }],
    ['POST', '/users', { username: 'scan-account', password: 'scan-passphrase', roles: ['editor'] }],
    ['POST', '/admin/transfer/exports/describe', { content: ['pages'], media: true, users: false, locales: ['de'] }],
    ['POST', '/admin/transfer/uploads', { size: 4, sha256: '0'.repeat(64) }],
  ].map(([method, path, body]) => ({
    url: `${target}/api${path}`,
    method,
    type: 'application/json',
    body: JSON.stringify(body),
    code: 200,
  }))
  const requests = [
    ...json,
    {
      url: `${target}/api/media`,
      method: 'POST',
      type: `multipart/form-data; boundary=${FORM_BOUNDARY}`,
      body: uploadBody('scan-upload.svg'),
      code: 200,
    },
    { url: `${target}/api/pages/${deleted}?locale=de`, method: 'DELETE', code: 200 },
  ]
  return { requests, ids: { pages: changed, blog: post, media: seed.photo, revision } }
}

function listRequests(target) {
  return [
    '/admin/pages?locale=de&limit=10&offset=0&sort=title',
    '/admin/blog?locale=de&limit=10&offset=0&sort=title',
    '/pages?locale=de&limit=10&offset=0&sort=title',
    '/media?folder=scan&recursive=true&q=scan&texts=true&sort=filename&limit=10&offset=0&locale=de',
  ].map((path) => ({ url: `${target}/api${path}`, code: 200 }))
}

function writeOpenApi(file, ids) {
  const made = sh(join(ROOT, 'node_modules', '.bin', 'tsx'), [
    join(ROOT, 'scripts', 'generate-api-types.ts'),
    '--document',
    file,
  ])
  if (made.status !== 0) throw new Error(`the OpenAPI document was not written: ${made.stderr.slice(0, 500)}`)
  const document = JSON.parse(readFileSync(file, 'utf8'))
  document.paths = Object.fromEntries(
    Object.entries(withStoredIds(document, ids).paths).map(([path, item]) => [`/api${path}`, item]),
  )
  writeFileSync(file, JSON.stringify(document))
}

function publicRequests(target) {
  return [
    '/',
    '/robots.txt',
    '/sitemap.xml',
    '/admin/login',
    '/ueber-uns',
    '/projekte',
    '/aktuelles',
    '/en/home',
    '/en/about',
    '/does-not-exist',
  ].map((path) => ({ url: `${target}${path}`, code: path === '/' ? 200 : undefined }))
}

async function confirmPassword(target, token) {
  if (token === null) return
  await fetch(`${target}/api/me/confirm-password`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ password: ADMIN.password }),
  }).catch(() => undefined)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const runtime = pickRuntime(args.runtime)
  buildPlayground(args.skipBuild)
  const [port, proxyPort] = await pickPorts(args.port, 2)
  const work = mkdtempSync(join(tmpdir(), 'kestrel-zap-'))
  const planDir = join(work, 'plan')
  mkdirSync(planDir)
  mkdirSync(args.out, { recursive: true })
  const dataDir = join(work, 'data')
  mkdirSync(dataDir)
  const logFile = join(work, 'server.log')
  const { url: target, stop } = await startTarget({ port, dataDir, logFile, env: SERVER_ENV })

  let exitCode = 0
  try {
    const { Api } = await import(new URL('../e2e/support/api.ts', import.meta.url).href)
    const { seedPlayground } = await import(new URL('../e2e/support/seed.ts', import.meta.url).href)
    const token = await signIn(target, ADMIN)
    const admin = new Api(target)
    admin.token = token
    log('seeding the site')
    const seed = await seedPlayground(admin)

    const writes = await writeRequests(target, token, seed)
    writeOpenApi(join(planDir, 'openapi.json'), writes.ids)

    const scans = [
      { name: 'public', token: null, requests: publicRequests(target) },
      {
        name: 'admin',
        token,
        requests: [
          ...writes.requests,
          ...listRequests(target),
          ...apiRequests(target, seed),
          ...['/admin', '/admin/pages', '/admin/media', '/admin/settings'].map((path) => ({
            url: `${target}${path}`,
            code: undefined,
          })),
        ],
      },
    ]
    const outcomes = []
    for (const scan of scans) {
      const plan = planYaml({
        name: scan.name,
        target,
        token: scan.token,
        active: args.active,
        minutes: args.minutes,
        requests: scan.requests,
      })
      const start = endOf(logFile)
      const fresh = setInterval(() => void confirmPassword(target, scan.token), REAUTHENTICATE_MS)
      await confirmPassword(target, scan.token)
      const ran = await runZap({
        runtime,
        name: scan.name,
        plan,
        token: scan.token,
        outDir: args.out,
        planDir,
        proxyPort,
      })
      clearInterval(fresh)
      const reportFile = join(args.out, `${scan.name}.json`)
      const starved = /OutOfMemoryError|unable to create native thread/.test(ran.zapLog)
      if (starved) log(`${scan.name}: ZAP ran out of memory or threads, so its attacks ended early`)
      const complete = ran.status === 0 && existsSync(reportFile) && !starved
      if (!complete) {
        log(`${scan.name}: the scan failed (exit ${ran.status}); see ${join(args.out, `${scan.name}.log`)}`)
        exitCode = 1
      }
      outcomes.push({
        name: scan.name,
        complete,
        seconds: ran.seconds,
        answers: apiAnswers(logFile, start),
        ...(args.active ? { rules: attackRules(ran.zapLog) } : {}),
        ...(complete ? summarize(reportFile) : { zapVersion: null, alerts: [], accepted: [] }),
      })
    }

    const summary = {
      schema: 1,
      tool: {
        name: 'zaproxy',
        image: ZAP_IMAGE,
        version: outcomes.find((outcome) => outcome.zapVersion !== null)?.zapVersion ?? null,
      },
      target: { repo: 'kestrel-web', ...gitInfo(), build: 'playground production build, 127.0.0.1' },
      mode: args.active ? 'active' : 'baseline',
      finishedAt: new Date().toISOString(),
      scans: outcomes.map((scan) => ({ ...scan, zapVersion: undefined })),
    }
    writeFileSync(join(args.out, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`)
    copyFileSync(logFile, join(args.out, 'server.log'))
    for (const scan of summary.scans) {
      log(
        `${scan.name}: ${scan.complete ? 'complete' : 'INCOMPLETE'} in ${scan.seconds}s, ${scan.alerts.length} alert type(s)`,
      )
      log(`  ${describeAnswers(scan.answers)}`)
      if (scan.rules !== undefined) log(`  ${describeRules(scan.rules)}`)
      for (const alert of scan.alerts)
        log(`  ${alert.risk.padEnd(13)} ${alert.pluginId.padEnd(6)} ${alert.name} (${alert.count})`)
      if (scan.accepted.length > 0)
        log(
          `  accepted: ${scan.accepted.map(({ alertRef, name, count }) => `${alertRef} ${name} (${count})`).join(', ')}`,
        )
    }
    log(`report: ${args.out}`)
  } catch (error) {
    console.error(error instanceof Error ? error.stack : String(error))
    exitCode = 1
  } finally {
    await stop()
    rmSync(work, { recursive: true, force: true })
  }
  process.exit(exitCode)
}

main()
