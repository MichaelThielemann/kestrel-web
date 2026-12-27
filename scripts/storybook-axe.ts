import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { chromium } from 'playwright-core'
import { compareAccepted, type AxeFinding } from './accepted-axe-findings.ts'

const STATIC_DIR = fileURLToPath(new URL('../storybook-static/', import.meta.url))
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const THEMES = (process.env.STORYBOOK_AXE_THEMES ?? 'light,dark,light-more,dark-more').split(',')
const REPORT = process.env.STORYBOOK_AXE_REPORT
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
}

interface IndexEntry {
  id: string
  title: string
  name: string
  type: string
}
interface Finding extends AxeFinding {
  impact: string
}

function isIndex(value: unknown): value is { entries: Record<string, IndexEntry> } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'entries' in value &&
    typeof value.entries === 'object' &&
    value.entries !== null
  )
}

if (!existsSync(join(STATIC_DIR, 'index.json'))) {
  console.error('storybook-static/index.json is missing; run `pnpm build-storybook` first.')
  process.exit(1)
}
const index: unknown = JSON.parse(readFileSync(join(STATIC_DIR, 'index.json'), 'utf8'))
if (!isIndex(index)) throw new Error('storybook-static/index.json has no entries')
const stories = Object.values(index.entries).filter((entry) => entry.type === 'story')

const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)).replace(
    /^([/\\])+/,
    '',
  )
  const file = join(STATIC_DIR, path === '' ? 'index.html' : path)
  if (!file.startsWith(STATIC_DIR) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
if (address === null || typeof address === 'string') throw new Error('the static server has no port')
const { port } = address

const browser = await chromium.launch()
const findings: Finding[] = []
const failures: { story: string; theme: string; error: string }[] = []

async function checkTheme(theme: string): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  const [scheme, contrast] = theme.split('-')
  await page.emulateMedia({ contrast: contrast === 'more' ? 'more' : 'no-preference' })
  for (const story of stories) {
    const errors: string[] = []
    const onError = (error: Error): void => {
      errors.push(error.message)
    }
    page.on('pageerror', onError)
    await page.goto(
      `http://127.0.0.1:${port}/iframe.html?id=${story.id}&viewMode=story&globals=theme:${scheme ?? 'light'};a11y.manual:!true`,
    )
    await page.waitForSelector('#storybook-root > *, .sb-show-errordisplay', { timeout: 15_000 })
    await page.waitForTimeout(150)
    page.off('pageerror', onError)
    const label = `${story.title} / ${story.name}`
    const shown = await page.locator('.sb-show-errordisplay').count()
    if (shown > 0 || errors.length > 0)
      failures.push({ story: label, theme, error: errors[0] ?? (await page.locator('#error-message').innerText()) })
    const result = await new AxeBuilder({ page }).withTags(TAGS).analyze()
    for (const violation of result.violations) {
      findings.push({
        story: label,
        theme,
        rule: violation.id,
        impact: violation.impact ?? 'unknown',
        targets: violation.nodes.map((node) => node.target.join(' ')),
      })
    }
  }
  await context.close()
}

try {
  await Promise.all(THEMES.map(checkTheme))
} finally {
  await browser.close()
  server.close()
}

for (const failure of failures)
  console.log(`render error  ${failure.theme.padEnd(10)}  ${failure.story}: ${failure.error}`)
const { unexpected, gone } = compareAccepted(findings, THEMES)
for (const finding of unexpected)
  console.log(
    `${finding.impact.padEnd(8)}  ${finding.theme.padEnd(10)}  ${finding.rule.padEnd(28)}  ${finding.story}  (${finding.targets.length}× ${finding.targets.slice(0, 3).join(', ')})`,
  )
for (const { rule, theme, story } of gone)
  console.log(
    `gone      ${theme.padEnd(10)}  ${rule.padEnd(28)}  ${story}: no longer at every element listed; update scripts/accepted-axe-findings.ts`,
  )
console.log(
  `${stories.length} stories × ${THEMES.length} themes: ${unexpected.length} axe violations, ${findings.length - unexpected.length} accepted, ${gone.length} accepted ones gone, ${failures.length} render errors`,
)
if (REPORT !== undefined) writeFileSync(REPORT, JSON.stringify({ findings, failures }, null, 2))
process.exitCode = unexpected.length > 0 || gone.length > 0 || failures.length > 0 ? 1 : 0
