import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { describe, expect, it } from 'vitest'
import { docsAnchor } from './ruleHelpers'

const HERE = dirname(fileURLToPath(import.meta.url))
const GUIDE = resolve(HERE, '..', '..', '..', 'docs', 'consuming-kestrel-web.md')

const PUBLISHED_PLUGIN_ANCHORS = [
  'consumer-slug-url',
  'deps-layer-range',
  'link-targets',
  'model-page-like-mount',
  'model-parent-offer',
  'ops-device-key',
  'ops-publish-all',
  'ops-trusted-proxies',
  'pipelines-public-override-field-step',
  'preset-delivery-dependencies',
  'preset-field-grants',
  'preset-llms-site-url',
  'preset-media-focus-grant',
  'preset-missing-sanitize-svg',
  'preset-override-delivery',
  'preset-override-drift',
  'preset-override-emit',
  'preset-override-group',
  'preset-override-path-steps',
  'preset-override-relay',
  'preset-own-pipeline-delivery',
  'preset-problem',
  'preset-queue-lanes',
  'preset-ratelimit-buckets',
  'preset-relay-scope',
  'preset-schemas-collections-ui',
  'preset-settings-llms',
  'preset-site-model-options',
  'responses-delivery-async',
  'runtime-media-event-ids',
  'runtime-media-trash-deletes',
  'scripts-that-call-kestrel-web-upgrade',
  'site-media-paths',
  'site-media-url-from-id',
  'site-private-fields',
  'site-settings-key',
  'static-route-cache',
  'static-server-cache',
  'static-unstable-key',
]

function headingSlug(heading: string): string {
  return heading
    .replace(/`/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/ /g, '-')
}

function guideAnchors(): Set<string> {
  const text = readFileSync(GUIDE, 'utf8')
  const anchors = new Set<string>()
  for (const match of text.matchAll(/^#{1,6}\s+(.+)$/gm)) anchors.add(headingSlug(match[1] ?? ''))
  for (const match of text.matchAll(/\bid="([^"]+)"/g)) anchors.add(match[1] ?? '')
  return anchors
}

function ruleSources(): { file: string; source: string }[] {
  return readdirSync(HERE)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => ({ file: name, source: readFileSync(join(HERE, name), 'utf8') }))
}

function usedAnchors(): Map<string, string> {
  const used = new Map<string, string>()
  for (const { file, source } of ruleSources()) {
    for (const match of source.matchAll(/docsAnchor\('([^']+)'\)/g)) used.set(match[1] ?? '', file)
  }
  return used
}

describe('upgrade finding documentation links', () => {
  it('collects the anchors the rules link to', () => {
    expect(usedAnchors().size).toBeGreaterThanOrEqual(8)
  })

  it('resolves every docs anchor of a rule finding to a heading or id of the consuming guide', () => {
    const anchors = guideAnchors()
    const missing = [...usedAnchors()]
      .filter(([anchor]) => !anchors.has(anchor))
      .map(([anchor, file]) => `${anchor} (${file})`)
    expect(missing).toEqual([])
  })

  it('keeps every anchor the published 3.x plugin links to as a target in the consuming guide', () => {
    const anchors = guideAnchors()
    expect(PUBLISHED_PLUGIN_ANCHORS.filter((anchor) => !anchors.has(anchor))).toEqual([])
  })

  it('links a finding to the guide of the layer version that carries the rule', () => {
    const { version } = boundaryCast<{ version: string }>(
      JSON.parse(readFileSync(resolve(HERE, '..', '..', '..', 'package.json'), 'utf8')),
      'json',
    )
    expect(docsAnchor('preset-problem')).toBe(
      `https://github.com/MichaelThielemann/kestrel-web/blob/v${version}/docs/consuming-kestrel-web.md#preset-problem`,
    )
  })
})
