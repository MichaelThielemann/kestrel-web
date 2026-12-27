import { readFileSync } from 'node:fs'
import { typeStatusPipeline } from './delivery-names'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { pipelineSteps } from '@michaelthielemann/kestrel/definePipeline'
import { describe, expect, it } from 'vitest'
import { customFieldTypes } from '../field-types'
import { contentTypes } from '../../../playground/shared/model'
import fieldTypes from '../../../playground/shared/field-types'
import {
  bulkQueueConfig,
  definePreset,
  featureOrder,
  presetBulkConfig,
  presetTransferConfig,
  staticPipelineNames,
  transferQueueConfig,
  lanesFor,
} from './index'
import type { CollectionModel, Feature, PresetPipelineChanges } from './index'
import { DEFAULT_COLLECTIONS, collectionPipelines, isGenericCollection, pipelinesByName } from './collections'

const allFeaturesRecord = {
  ratelimit: 1,
  sanitizeSvg: 1,
  references: 1,
  links: 1,
  delivery: 1,
  redirects: 1,
  images: 1,
  replication: 1,
  migrations: 1,
  audit: 1,
  insights: 1,
  eventsQueue: 1,
  workflow: 1,
  revisions: 1,
  mfa: 1,
  presence: 1,
  inbox: 1,
  transfer: 1,
  trash: 1,
  bulk: 1,
} satisfies Record<Feature, 1>

const mediaModule = {
  use: '@michaelthielemann/kestrel-media-default',
  config: { trashRetentionDays: 30, replaceOriginals: true },
}
const bulkRoutes = presetBulkConfig({
  features: featureOrder,
  collections: DEFAULT_COLLECTIONS,
  modules: [mediaModule],
})
const bulkLane = bulkQueueConfig(bulkRoutes).lanes

const allModules = [
  { use: '@michaelthielemann/kestrel-blobstore-filesystem' },
  { use: '@michaelthielemann/kestrel-replication-sqlite', config: { siteId: 'test-site' } },
  { use: '@michaelthielemann/kestrel-persistence-sqlite' },
  { use: '@michaelthielemann/kestrel-sanitize-svg' },
  mediaModule,
  { use: '@michaelthielemann/kestrel-images-default' },
  { use: '@michaelthielemann/kestrel-authn-multi', config: { idleTimeoutSeconds: 900 } },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default', config: { trashRetentionDays: 30 } },
  { use: '@michaelthielemann/kestrel-references-default', config: { richtextLinks: true } },
  { use: '@michaelthielemann/kestrel-links-default' },
  {
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'pages.body': 'x', 'redirects.rules': 'y' } },
  },
  { use: '@michaelthielemann/kestrel-renderer-nuxt' },
  { use: '@michaelthielemann/kestrel-delivery-static', config: { dependencies: { render: 'events' } } },
  { use: '@michaelthielemann/kestrel-redirects-default' },
  { use: '@michaelthielemann/kestrel-audit-persistence', config: { retentionDays: 365 } },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  {
    use: '@michaelthielemann/kestrel-events-queue',
    config: {
      lanes: {
        pages: ['republishOutput', 'refreshLlms'],
        indexes: ['refreshIndexes'],
        variants: ['generateImageVariants', 'refreshImageVariants'],
        ...transferQueueConfig(presetTransferConfig({ features: featureOrder, collections: DEFAULT_COLLECTIONS }))
          .lanes,
        ...bulkLane,
      },
    },
  },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-migrations-default' },
  { use: '@michaelthielemann/kestrel-insights' },
  { use: '@michaelthielemann/kestrel-revisions-default' },
  { use: '@michaelthielemann/kestrel-mfa-totp', config: { secretKey: '5a'.repeat(32) } },
  { use: '@michaelthielemann/kestrel-presence-memory', config: { peek: true } },
  {
    use: '@michaelthielemann/kestrel-inbox-default',
    config: {
      types: [
        'account.passwordSet',
        'account.updated',
        'account.secondFactorReset',
        'transfer.finished',
        'transfer.failed',
        'workflow.missed',
        'bulk.finished',
      ],
    },
  },
  { use: '@michaelthielemann/kestrel-bulk-default', config: bulkRoutes },
  { use: '@michaelthielemann/kestrel-transfer-default' },
  { use: '@michaelthielemann/kestrel-workflow-default', config: { collections: {} } },
]

const KEEPS_HISTORICAL_NAMES = new Set(['pages'])

describe('featureOrder', () => {
  it('covers exactly the Feature union', () => {
    expect([...featureOrder].sort()).toEqual(Object.keys(allFeaturesRecord).sort())
  })
})

const RESERVING = ['@michaelthielemann/kestrel-site-default', '@michaelthielemann/kestrel-redirects-default']
const searchingModules = allModules.map((entry) => {
  if (RESERVING.includes(entry.use))
    return { ...entry, config: { ...entry.config, reservedPaths: ['/_search', '/_data'] } }
  if (entry.use === '@michaelthielemann/kestrel-delivery-static')
    return {
      ...entry,
      config: {
        search: { enabled: true },
        data: { collections: { pages: { liveWhen: { status: 'published' }, fields: ['title'] } } },
        dependencies: { render: 'events' },
      },
    }
  if (entry.use !== '@michaelthielemann/kestrel-events-queue') return entry
  return {
    ...entry,
    config: {
      lanes: {
        ...lanesFor(featureOrder, { search: true, data: true, replaceOriginals: true }),
        ...transferQueueConfig(presetTransferConfig({ features: featureOrder, collections: DEFAULT_COLLECTIONS }))
          .lanes,
        ...bulkLane,
      },
    },
  }
})

describe('staticPipelineNames', () => {
  it("equals definePreset's pipeline names for every feature and the default collections, minus collection-derived names", () => {
    const preset = definePreset({
      modules: searchingModules,
      features: featureOrder,
      collections: DEFAULT_COLLECTIONS,
      audit: { recordChanges: true },
    })
    const generated = new Set(preset.pipelines.map((pipeline) => pipeline.name))

    for (const [name, model] of Object.entries(DEFAULT_COLLECTIONS)) {
      generated.delete(typeStatusPipeline(name))
      if (KEEPS_HISTORICAL_NAMES.has(name) || !isGenericCollection(name)) continue
      for (const pipelineName of Object.keys(pipelinesByName(collectionPipelines(name, model))))
        generated.delete(pipelineName)
    }

    expect(generated).toEqual(new Set(staticPipelineNames))
  })
})

describe('HTTP triggers', () => {
  it('binds every composed pipeline to at most one HTTP trigger', () => {
    const preset = definePreset({ modules: searchingModules, features: featureOrder, collections: DEFAULT_COLLECTIONS })
    const httpTriggers = preset.triggers.filter(
      (trigger): trigger is { http: string; pipeline: string } => 'http' in trigger,
    )

    const perPipeline = new Map<string, string[]>()
    for (const trigger of httpTriggers) {
      const existing = perPipeline.get(trigger.pipeline) ?? []
      existing.push(trigger.http)
      perPipeline.set(trigger.pipeline, existing)
    }
    const boundTwice = [...perPipeline.entries()].filter(([, triggers]) => triggers.length > 1)

    expect(boundTwice).toEqual([])
  })
})

describe('permission gates', () => {
  const WITHOUT_PERMISSION = [
    'me',
    'logout',
    'changePassword',
    'confirmPassword',
    'listOwnSessions',
    'endOwnSession',
    'endOtherSessions',
    'sessionTimes',
    'adminSchemaModel',
    'inboxMessages',
    'inboxUnread',
    'markInboxRead',
    'removeInboxMessages',
    'linksReportScope',
    'referencesReportScope',
    'listBulkJobs',
    'readBulkJob',
    'cancelBulkJob',
    'retryBulkJob',
    'removeBulkJob',
  ]

  it('gives every pipeline that runs authn.requireUser an authz.require step, except the listed ones', () => {
    const preset = definePreset({ modules: searchingModules, features: featureOrder, collections: DEFAULT_COLLECTIONS })
    const ungated = preset.pipelines
      .filter((pipeline) => {
        const steps = pipelineSteps(pipeline.steps)
        return steps.includes('authn.requireUser') && !steps.some((step) => step.startsWith('authz.require:'))
      })
      .map((pipeline) => pipeline.name)

    expect(
      ungated.filter((name) => !WITHOUT_PERMISSION.includes(name)),
      'add authz.require:<permission> to these pipelines',
    ).toEqual([])
    expect([...ungated].sort(), 'the list names a pipeline that has a permission step or does not exist').toEqual(
      [...WITHOUT_PERMISSION].sort(),
    )
  })
})

describe('the features table in docs/consuming-kestrel-web.md', () => {
  it('lists exactly the features in featureOrder', () => {
    const docsPath = fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url))
    const doc = readFileSync(docsPath, 'utf-8')
    const start = doc.indexOf('### Features\n')
    const afterHeading = doc.slice(start + '### Features\n'.length)
    const end = afterHeading.search(/\n#{1,6} /)
    const section = end === -1 ? afterHeading : afterHeading.slice(0, end)

    const names = [...section.matchAll(/^\|\s*`([a-zA-Z]+)`\s*\|/gm)].map((match) => match[1])

    expect(names.length).toBeGreaterThan(0)
    expect([...names].sort()).toEqual([...featureOrder].sort())
  })
})

describe('docs/deployment.md', () => {
  const doc = readFileSync(fileURLToPath(new URL('../../../docs/deployment.md', import.meta.url)), 'utf-8')
  const section = (heading: string): string => {
    const start = doc.indexOf(`\n## ${heading}`)
    expect(start).toBeGreaterThan(-1)
    const rest = doc.slice(start + 1)
    const end = rest.slice(3).search(/\n## /)
    return end === -1 ? rest : rest.slice(0, end + 3)
  }

  it('restarts the systemd unit after a failure with a delay longer than the instance lock retries need', () => {
    const unit = section('5. systemd')
    expect(unit).toContain('Restart=on-failure')
    expect(unit).toContain('RestartSec=15s')
    expect(unit).not.toMatch(/^RestartSec=5$/m)
  })

  it('explains that the instance lock is free again after each kind of stop', () => {
    const text = section('10. Zero downtime, and why there is none')
    expect(text).toContain('instance-locked')
    expect(text).toContain('allowConcurrentProcesses')
    expect(text).toMatch(/clean stop[^.]*at once/)
    expect(text).toMatch(/crash[^.]*at once/)
    expect(text).toMatch(/power loss[^.]*at once/)
  })

  it('names the step log variable and the three values', () => {
    const env = section('2. Environment')
    expect(env).toContain('KESTREL_STEP_LOG')
    for (const value of ['all', 'errors', 'off']) expect(env).toContain(`\`${value}\``)
  })

  it('keeps the instance lock sidecar out of backups', () => {
    expect(section('3. Persistent state')).toContain('kestrel.db.instance')
  })

  it('says that the queue claims no further row once stop begins, after the open requests ended', () => {
    const text = section('10. Zero downtime, and why there is none')
    expect(text).toMatch(/claim no further row/)
    expect(text).toContain('NITRO_SHUTDOWN_TIMEOUT')
    expect(text).toMatch(/open requests/)
  })

  it('describes the stop deadline the layer derives from NITRO_SHUTDOWN_TIMEOUT and the case without the variable', () => {
    const text = section('10. Zero downtime, and why there is none').replace(/\s+/g, ' ')
    expect(text).toMatch(/calls `stop\(\)` with half of it, rounded down/)
    expect(text).toMatch(/otherwise half of the server's 30000 ms default, 15000 ms/)
    expect(text).toMatch(/A `shutdownTimeoutMs` in the config takes precedence over both/)
    expect(text).toMatch(/leaves the teardown no time/)
    expect(text).toMatch(/does not abort a run that is still working/)
    expect(text).toMatch(/runs that can still be active are cron, event \(queue\) and background runs/)
    expect(text).toMatch(/skips the teardown whenever the drain uses the window/)
    expect(text).toMatch(/Nitro still uses a negative value, so its timer fires at once/)
  })

  it('promises step lines in the log section only for the mode that writes them', () => {
    const logs = section('11. Reading the logs')
    expect(logs).toMatch(/One `step` line per pipeline step[^\n]*KESTREL_STEP_LOG/)
    expect(logs).toMatch(/`error` line/)
  })

  it('says that KESTREL_STEP_LOG only works where the config passes envStepLog()', () => {
    const env = section('2. Environment')
    const row = env.split('\n').find((line) => line.startsWith('| `KESTREL_STEP_LOG`'))
    expect(row).toContain('stepLog: envStepLog()')
    expect(row).toContain('#kestrel/config')
    expect(env).toMatch(/`envStepLog\(\)` is optional[\s\S]*?does not call it/)
    expect(section('4. A worked run')).toMatch(/KESTREL_STEP_LOG[^\n]*\n?[^\n]*(envStepLog|§2)/)
  })

  it('says that a unit that only reacts to process exit does not restart on a lost instance lock, and which health timer does', () => {
    const text = section('8. Health, readiness and restarts')
    expect(text).toMatch(/Restart=on-failure[^.]*(only|does not)[^.]*(exit|\/api\/health)/)
    expect(text).toMatch(/deleted or replaced/)
    const unit = section('5. systemd')
    expect(unit).toContain('mysite-health.timer')
    expect(unit).toContain('%{http_code}')
    expect(unit).toContain('systemctl restart mysite')
  })

  it('lists the security entries the audit feature writes, with the cases it does not cover', () => {
    const text = section('11. Reading the logs')
    expect(text).toContain('user.secondFactorReset')
    expect(text).toMatch(/IP allowlist/)
    expect(text).toMatch(/a 403 or 429 kestrel answered/)
  })

  it('says that deleting a user writes no entry and strips the user from all of their entries', () => {
    const text = section('11. Reading the logs').replace(/\s+/g, ' ')
    expect(text).toMatch(/[Dd]eleting a user writes no entry of its own/)
    expect(text).toMatch(/identityId[^.]*every (param|parameter)/)
    expect(text).toMatch(/collect the entries before the deletion/)
  })

  it('says that a lock check that cannot be made leaves no trace in the probe answers or the log', () => {
    const text = section('8. Health, readiness and restarts').replace(/\s+/g, ' ')
    expect(text).toMatch(/check that cannot be made[^.]*(both probes|\/api\/health and \/api\/ready)[^.]*200/)
    expect(text).toMatch(/carr(y|ies) no hint/)
    expect(text).toMatch(/nothing is logged/)
    expect(text).toMatch(/[Mm]onitor[^.]*free space[^.]*write access[^.]*data directory/)
  })

  it('tells that the health timer needs loopback in the site allowlist and the client header over a socket', () => {
    const unit = section('5. systemd').replace(/\s+/g, ' ')
    expect(unit).toMatch(/NUXT_KESTREL_ACCESS_SITE[^.]*127\.0\.0\.1[^.]*403[^.]*never restarts/)
    expect(unit).toMatch(/--unix-socket[^.]*-H 'X-Real-IP: 127\.0\.0\.1'/)
  })

  it('names the client address and the cleaning of the username among what stays after a user is deleted', () => {
    const text = section('11. Reading the logs').replace(/\s+/g, ' ')
    expect(text).toMatch(/while the event, the time and the client address `ip` stay/)
    expect(text).toMatch(/retentionDays[^.]*(removes|prunes)[^.]*address/)
    expect(text).toMatch(/cut to 256 characters[^.]*control characters[^.]*replaced by spaces/)
    expect(text).toMatch(/password confirmation does not/)
  })

  it('states the stop windows of the systemd unit and of Cloud Foundry with their units', () => {
    expect(section('5. systemd')).toMatch(/^TimeoutStopSec=90s$/m)
    const text = section('10. Zero downtime, and why there is none')
    expect(text).toMatch(/NITRO_SHUTDOWN_TIMEOUT` \(milliseconds, 30000 by default\)/)
    expect(text).toMatch(/45 s/)
    const cf = text.slice(text.indexOf('### Cloud Foundry'), text.indexOf('### Re-rendering'))
    expect(cf).toContain('NITRO_SHUTDOWN_TIMEOUT')
    expect(cf).toContain('shutdownTimeoutMs')
    expect(cf).toMatch(/10 s/)
    expect(cf).toMatch(/NITRO_SHUTDOWN_TIMEOUT=4000/)
    expect(cf).toMatch(/gives `stop\(\)` 2000 ms/)
    expect(cf.replace(/\s+/g, ' ')).toMatch(/about 6 s, and at most twice the variable, 8 s/)
    expect(cf).toMatch(/frames written since the last (replication )?sync/)
  })

  it('says that no stop leaves a lock to wait for', () => {
    const text = [section('5. systemd'), section('10. Zero downtime, and why there is none')]
      .join('\n')
      .replace(/\s+/g, ' ')
    expect(text).toMatch(/power loss (and|or) a hard reset[^.]*takes (it|the lock) at once/)
    expect(text).toMatch(/needs no waiting/)
    expect(text).not.toMatch(/heartbeat has to run out|TTL of 60/)
  })

  const subsection = (parent: string, heading: string): string => {
    const text = section(parent)
    const start = text.indexOf(`\n### ${heading}\n`)
    expect(start).toBeGreaterThan(-1)
    const rest = text.slice(start + 1)
    const end = rest.slice(4).search(/\n### /)
    return end === -1 ? rest : rest.slice(0, end + 4)
  }
  const nginxBlocks = (text: string): string[] =>
    [...text.matchAll(/```nginx\n([\s\S]*?)```/g)].map((match) => match[1] ?? '')
  const s3Heading = 'Serve the static export from an S3 bucket'
  const scaling = '7.5 Scaling public traffic'
  const cloudFoundry = '10. Zero downtime, and why there is none'

  it('keeps the suffix rule for sidecar and temporary files in force below /media/', () => {
    const rule = 'location ~ \\.(meta\\.json|kestrel-tmp)$ { return 404; }'
    const consuming = readFileSync(
      fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url)),
      'utf-8',
    )
    const vm = nginxBlocks(subsection(scaling, 'Serve the static export')).join('\n')
    const s3 = nginxBlocks(subsection(scaling, s3Heading)).join('\n')
    for (const block of [vm, s3, consuming]) {
      expect(block).toContain(rule)
      expect(block).not.toContain('^~ /media/')
    }
    expect(s3).toMatch(/^ {2}location \/media\/ \{$/m)
    for (const [block, indent] of [
      [vm, '  '],
      [consuming, ''],
    ] as const) {
      const start = block.indexOf(`${indent}location /media/ {`)
      expect(start).toBeGreaterThan(-1)
      const media = block.slice(start, block.indexOf(`\n${indent}}\n`, start))
      const nested = media.indexOf(rule)
      expect(nested).toBeGreaterThan(-1)
      expect(nested).toBeLessThan(media.indexOf('variants/'))
      expect(media).toContain('"public, max-age=31536000, immutable" always')
    }
  })

  it('gives the static host the headers of the Node server when originals can be replaced: no-cache for everything under /media/', () => {
    const rule = 'location ~ \\.(meta\\.json|kestrel-tmp)$ { return 404; }'
    const consuming = readFileSync(
      fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url)),
      'utf-8',
    )
    const vm = nginxBlocks(subsection(scaling, 'Serve the static export')).join('\n')
    for (const [block, indent] of [
      [vm, '  '],
      [consuming, ''],
    ] as const) {
      const first = block.indexOf(`${indent}location /media/ {`)
      const start = block.indexOf(`${indent}location /media/ {`, first + 1)
      expect(start).toBeGreaterThan(first)
      const media = block.slice(start, block.indexOf(`\n${indent}}\n`, start))
      expect(media).toContain(rule)
      expect(media).toContain('add_header Cache-Control "no-cache" always;')
      expect(media).toContain("default-src 'none'; sandbox")
      expect(media).toContain('add_header X-Content-Type-Options nosniff always;')
      expect(media).not.toContain('immutable')
      expect(media).not.toContain('variants/')
    }
    const s3 = subsection(scaling, s3Heading).replace(/\s+/g, ' ')
    expect(s3).toContain('replace the map by `add_header Cache-Control "no-cache";`')
    expect(consuming.replace(/\s+/g, ' ')).toContain('one `Cache-Control` for everything under `/media/`')
  })

  it("answers an unknown path with the project's own 404 page, from a file and never from the process", () => {
    const text = section(scaling)
    const vm = nginxBlocks(subsection(scaling, 'Serve the static export')).join('\n')
    const s3 = nginxBlocks(subsection(scaling, s3Heading)).join('\n')
    for (const conf of [vm, s3]) {
      expect(conf).toMatch(/error_page (?:403 )?404 (?:=404 )?\/404\.html;/)
      expect(conf).toMatch(/location = \/404\.html \{\s+root \S+;\s+internal;\s+\}/)
    }
    expect(vm).toContain('error_page 404 /404.html;')
    expect(text.replace(/\s+/g, ' ')).toContain('answers every 404 that nginx itself answers')
    expect(text).toMatch(/<html lang="[a-z-]+">/)
    expect(text).toContain('<meta charset="utf-8">')
    expect(text).toContain('<a href="/">')
    expect(text).not.toContain('@origin_404')
    const consuming = readFileSync(
      fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url)),
      'utf-8',
    ).replace(/\s+/g, ' ')
    expect(consuming).toContain('`404.html` of the project')
    expect(consuming).toContain('`docs/deployment.md` §7.5')
  })

  it("serves the static export from an S3 bucket with the headers of the filesystem example and none of the visitor's credentials", () => {
    const conf = nginxBlocks(subsection(scaling, s3Heading)).join('\n')
    expect(conf).toContain("default-src 'none'; sandbox")
    expect(conf).toContain('add_header X-Content-Type-Options nosniff always;')
    expect(conf).toMatch(/~\^\/media\/\[\^\/\]\+\/variants\/ {2}"no-cache";/)
    expect(conf).toMatch(/default {19}"public, max-age=31536000, immutable";/)
    expect(conf).toContain('add_header Cache-Control $kestrel_media_cache;')
    expect(conf).toContain('add_header Cache-Control "no-cache";')
    expect(conf).not.toMatch(/Cache-Control[^\n]*always/)
    expect(conf).not.toContain('try_files')
    expect(conf.match(/proxy_pass \$kestrel_bucket\$kestrel_object;/g)).toHaveLength(4)
    expect(conf.match(/proxy_set_header Cookie "";/g)).toHaveLength(4)
    expect(conf.match(/proxy_set_header Authorization "";/g)).toHaveLength(4)
    expect(conf.match(/proxy_set_header Host \$proxy_host;/g)).toHaveLength(4)
    expect(conf.match(/proxy_intercept_errors on;/g)).toHaveLength(4)
    expect(conf.match(/limit_except GET HEAD \{ deny all; \}/g)).toHaveLength(4)
    expect(conf.match(/if \(\$kestrel_object = ""\) \{ return 404; \}/g)).toHaveLength(4)
    expect(conf).toContain('error_page 403 404 =404 /404.html;')
    expect(conf).toMatch(/location = \/404\.html \{\s+root \/srv\/mysite\/errors;\s+internal;\s+\}/)
    expect(conf).not.toContain('@not_found')
    expect(conf).toContain('proxy_ssl_server_name on;')
    expect(conf).toContain('proxy_ssl_verify on;')
    expect(conf).toMatch(/^ {2}resolver \S+ valid=30s/m)
    expect(conf).toContain('set $kestrel_bucket https://')
  })

  it('falls back from /_nuxt/ to the process and names the public files it serves instead of falling back for every path', () => {
    const conf = nginxBlocks(subsection(scaling, s3Heading)).join('\n')
    const nuxt = conf.slice(conf.indexOf('  location /_nuxt/ {'), conf.indexOf('  location /media/ {'))
    expect(nuxt).toContain('error_page 403 404 = @app;')
    expect(conf).toMatch(/location @app \{\s+proxy_pass http:\/\/127\.0\.0\.1:8080;\s+\}/)
    expect(conf).toMatch(/location ~ \^\/\(favicon\\\.ico\|fonts\/\) \{\s+proxy_pass http:\/\/127\.0\.0\.1:8080;/)
    expect(conf.slice(conf.indexOf('  location /media/ {'))).not.toContain('@app')
    expect(conf).toContain('location ~ ^/(admin|_preview)(/|$) {')
  })

  it('limits the reads of /api/ per address in a location of its own, in front of the process', () => {
    const reverse = section('7. Reverse proxy')
    const scalingText = section(scaling)
    for (const text of [reverse, scalingText]) {
      expect(text).toContain('limit_req_zone')
      expect(text).toContain('limit_req ')
      expect(text).toContain('limit_req_status 429;')
    }
    const proxyConf = nginxBlocks(reverse).join('\n')
    expect(proxyConf).toMatch(/geo \$kestrel_known_address \{\s+default 0;/)
    expect(proxyConf).toMatch(
      /map "\$request_method:\$kestrel_known_address" \$kestrel_api_key \{\s+default "";\s+"~\^\(GET\|HEAD\):0\$" \$binary_remote_addr;/,
    )
    expect(proxyConf).toContain('limit_req_zone $kestrel_api_key zone=api:10m rate=5r/s;')
    const confs = [
      proxyConf,
      nginxBlocks(subsection(scaling, 'Serve the static export')).join('\n'),
      nginxBlocks(subsection(scaling, s3Heading)).join('\n'),
      nginxBlocks(subsection(scaling, 'Cache the rendered site')).join('\n'),
    ]
    for (const conf of confs) {
      expect(conf).not.toMatch(/location ~ \^\/\((?:api\|admin|admin\|api)\|/)
      const api = /location \^~ \/api\/ \{([^}]*)\}/.exec(conf)?.[1] ?? ''
      expect(api).toContain('limit_req zone=api burst=40 nodelay;')
      expect(api).toContain('limit_req_status 429;')
      expect(api).toContain('gzip off;')
      expect(api).toContain('proxy_pass http://127.0.0.1:8080;')
      const rest = /location ~ \^\/\(admin\|_preview\)\(\/\|\$\) \{([^}]*)\}/.exec(conf)?.[1] ?? ''
      expect(rest).toContain('proxy_pass http://127.0.0.1:8080;')
      expect(rest).not.toContain('limit_req')
    }
    const flat = reverse.replace(/\s+/g, ' ')
    expect(flat).toContain('Only `GET` and `HEAD` are counted, so saving never ends in 429')
    expect(flat).toContain('5 times 65 ms is about a third of the thread')
    expect(flat).toContain('not through nginx, so they are not counted')
    expect(flat).toContain('A limit per address does not bound a flood from many addresses')
    expect(flat).toContain('overrides: { "@michaelthielemann/kestrel-content-default": { maxLimit } }')
    expect(flat).toContain('a request with a larger `limit` is answered 400')
    expect(flat).toContain(
      'the reference picker and the page assignment of mounted collections. The page sizes of the collection lists, the media library and the media trash follow the value',
    )
    expect(scalingText.replace(/\s+/g, ' ')).toContain('the `limit_req_zone` of §7 belongs to this server as well')
    expect(subsection(cloudFoundry, 'Cloud Foundry').replace(/\s+/g, ' ')).toContain(
      'the four `proxy_pass http://127.0.0.1:8080;` lines',
    )
  })

  it('tells the operator how to check the S3 setup', () => {
    const text = subsection(scaling, s3Heading).replace(/\s+/g, ' ')
    expect(text).toContain('nginx -t')
    expect(text).toContain('curl -skI https://example.com/')
    expect(text).toContain('`.meta.json` next to an original (404)')
    expect(text).toContain('s3:GetObject')
    expect(text).toContain('a closed list does not protect them')
    expect(text).toContain('`limit_except GET HEAD` lets nothing but reads reach the bucket')
    expect(section('7. Reverse proxy').replace(/\s+/g, ' ')).toContain(s3Heading)
  })

  it("gives Cloud Foundry a manifest that agrees with the starter's README and an environments file that parses", () => {
    const cf = subsection(cloudFoundry, 'Cloud Foundry')
    const manifestOf = (text: string, containing: string): string =>
      [...text.matchAll(/```yaml\n(applications:\n[\s\S]*?)```/g)]
        .map((match) => match[1] ?? '')
        .find((block) => block.includes(containing)) ?? ''
    const manifest = manifestOf(cf, 'nodejs_buildpack')
    const starterManifest = manifestOf(
      readFileSync(fileURLToPath(new URL('../../../packages/create-kestrel/README.md', import.meta.url)), 'utf-8'),
      'NITRO_SHUTDOWN_TIMEOUT',
    )
    for (const line of [
      'instances: 1',
      'health-check-type: http',
      'health-check-http-endpoint: /api/health',
      'NITRO_SHUTDOWN_TIMEOUT: 4000',
    ]) {
      expect(manifest).toContain(line)
      expect(starterManifest).toContain(line)
    }
    expect(manifest).toMatch(/health-check-invocation-timeout: \d+/)
    expect(manifest).not.toContain('health-check-type: process')
    expect(manifest).not.toMatch(/^\s+(KESTREL_S3_SECRET_ACCESS_KEY|KESTREL_ADMIN_PASSWORD_HASH): (?!\(\()/m)
    expect(cf).toContain('`exec node server/index.mjs`')
    const environments = boundaryCast<{
      environments: { prod: { target: { adapter: string; manifest: string; vars: Record<string, unknown> } } }
    }>(JSON.parse(/```json\n(\{\n {2}"environments"[\s\S]*?\n\})\n```/.exec(cf)?.[1] ?? 'null'), 'json')
    const target = environments.environments.prod.target
    expect(target.adapter).toBe('@michaelthielemann/kestrel-target-cloudfoundry')
    expect(target.manifest).toBe('deploy/manifest.yml')
    const placeholders = [...manifest.matchAll(/\(\((\w+)\)\)/g)].map((match) => match[1])
    expect(placeholders.length).toBeGreaterThan(0)
    for (const name of placeholders) expect(Object.keys(target.vars)).toContain(name)
    expect(cf).toContain('packages/target-cloudfoundry/README.md')
    expect(cf).toContain('docs/operations.md')
  })

  it('describes the changes that turn the S3 block into the nginx.conf of a Cloud Foundry nginx app', () => {
    const cf = subsection(cloudFoundry, 'Cloud Foundry').replace(/\s+/g, ' ')
    expect(cf).toContain('the three map blocks of §7.5')
    expect(cf).toContain('changes in six places')
    expect(cf).toContain('`root /home/vcap/app;` replaces the `root` of `location = /404.html`')
    expect(cf).toContain('assumes that the nginx buildpack runs the app from `/home/vcap/app`')
    expect(cf).toContain('listen {{port}};')
    expect(cf).toContain('resolver {{nameservers}} valid=30s ipv6=off;')
    expect(cf).toContain('set $kestrel_app http://mysite-app.apps.internal:8080;')
    expect(cf).toContain('proxy_pass $kestrel_app;')
    expect(cf).toContain("the address nginx appends (the router's, or with `real_ip` the client's restored one)")
    expect(cf).toContain('`NUXT_KESTREL_ACCESS_PROXY_HOPS` to `2`')
    expect(cf).toMatch(
      /range of the platform's container \(overlay\) network, as a CIDR, into `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`/,
    )
    expect(cf).toContain('- route: example.com')
    expect(cf).toContain('- route: mysite-app.apps.internal')
    expect(cf).toContain('`include mime.types;` relies on the nginx buildpack providing that file')
    expect(cf).toContain('`engines.node` to `>=22.18.0`')
  })

  it('tells the operator to forward single paths of the API and that a forwarded write is refused while an admin list is set', () => {
    const text = section(cloudFoundry).replace(/\s+/g, ' ')
    expect(text).toContain('Forward single paths to the origin, not the whole of `/api/`')
    expect(text).toContain(
      "A write under `/api/` counts as admin: with `NUXT_KESTREL_ACCESS_ADMIN` set, a visitor's `POST` through the static host gets 403 at the origin",
    )
  })

  it('asks for a container restart policy that restarts without a retry limit', () => {
    const text = section('6. Container').replace(/\s+/g, ' ')
    expect(text).toMatch(/--restart unless-stopped/)
    expect(text).not.toMatch(/longer than 60 s/)
    expect(text).toContain('§10')
  })
})

describe('docs/consuming-kestrel-web.md', () => {
  const doc = readFileSync(fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url)), 'utf-8')

  it("shows the createPage override example as the preset composes it, apart from the playground's own field checks", () => {
    const start = doc.indexOf('  overrides: {\n    createPage: [')
    expect(start).toBeGreaterThan(-1)
    const open = doc.indexOf('[', start)
    const close = doc.indexOf('\n    ],', open)
    const example: unknown = JSON.parse(
      doc
        .slice(open, close + '\n    ]'.length)
        .replace(/\{ atomic:/g, '{ "atomic":')
        .replace(/,(\s*[\]}])/g, '$1'),
    )
    const fixture = boundaryCast<{ pipelines: Record<string, unknown[]> }>(
      JSON.parse(readFileSync(fileURLToPath(new URL('./__fixtures__/playground.json', import.meta.url)), 'utf-8')),
      'json',
    )
    const ownFields = new Set(
      Object.keys(customFieldTypes(contentTypes, fieldTypes).pages ?? {}).map(
        (field) => `validate.check:pages.${field}`,
      ),
    )
    expect(example).toEqual(
      (fixture.pipelines.createPage ?? []).filter((entry) => typeof entry !== 'string' || !ownFields.has(entry)),
    )
  })

  it('sends forms and search to an external service and names the origin route as the public write endpoint', () => {
    const start = doc.indexOf('**Forms and search.**')
    expect(start).toBeGreaterThan(-1)
    const text = doc.slice(start, doc.indexOf('\n### ', start)).replace(/\s+/g, ' ')
    expect(text).toContain('`anonymous` in `authz-roles` cannot be granted a write permission')
    expect(text).toContain('The Node app stays editorial and stores no visitor data')
    expect(text).toContain('forwards that one path to the service and not to the origin')
    expect(text).toMatch(/route of your own in `server\/api\/` runs on the origin and makes it a public write endpoint/)
    expect(text).toContain('(§8, "Index files")')
    expect(doc.indexOf('**Hybrid: forwarding paths of the API to the origin.**')).toBeLessThan(start)
  })

  it('states that a write under /api counts as admin whoever sends it, and forwards single paths instead of the whole API', () => {
    const flat = doc.replace(/\s+/g, ' ')
    expect(flat).toContain('a trigger that writes, such as the `POST /myRoute` above, counts as admin')
    expect(flat).toContain('every request under `/api` that is not a `GET`, `HEAD` or `OPTIONS`')
    expect(flat).toContain('covers a trigger of your own and a Nitro route in `server/api/` alike')
    expect(flat).toContain('Emptying the list is no way out')
    expect(flat).toContain(
      'Other reads under `/api/`, such as a search, stay in `site`; `/api/me`, `/api/users`, `/api/admin/*` and the media folders, trash and list are admin reads',
    )
    const start = doc.indexOf('**Hybrid: forwarding paths of the API to the origin.**')
    const hybrid = doc.slice(start, doc.indexOf('**Forms and search.**', start))
    expect(hybrid).toContain('location = /api/search {')
    expect(hybrid).not.toContain('location /api/ {')
    expect(hybrid.replace(/\s+/g, ' ')).toContain(
      'a rule for the whole of `/api/` would also pass the sign-in and the admin API of the origin to every visitor',
    )
    expect(hybrid.replace(/\s+/g, ' ')).toContain("a visitor's `POST` through the host gets 403 at the origin")
  })

  it('restricts the replication-sqlite override of allowConcurrentProcesses to the replication feature', () => {
    const start = doc.indexOf('**One process per database file.**')
    expect(start).toBeGreaterThan(-1)
    const bullet = doc.slice(start, doc.indexOf("Anything the builder doesn't expose", start))
    expect(bullet).toMatch(/replication-sqlite[^.]*only[^.]*`replication` feature/)
  })
})

describe('the option table of presetModuleConfig() in docs/consuming-kestrel-web.md', () => {
  it('lists exactly the keys of PresetModuleConfigOptions', () => {
    const doc = readFileSync(fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url)), 'utf-8')
    const heading = '### `presetModuleConfig()` options\n'
    const afterHeading = doc.slice(doc.indexOf(heading) + heading.length)
    const section = afterHeading.slice(0, afterHeading.search(/\n#{1,6} /))
    const documented = [...section.matchAll(/^\|\s*`([a-zA-Z]+)`\s*\|/gm)].map((match) => match[1])

    const source = readFileSync(fileURLToPath(new URL('./config.ts', import.meta.url)), 'utf-8')
    const body = source.slice(source.indexOf('export interface PresetModuleConfigOptions {'))
    const declared = [...body.slice(0, body.indexOf('\n}\n')).matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map(
      (match) => match[1],
    )

    expect(declared.length).toBeGreaterThan(0)
    expect([...documented].sort()).toEqual([...declared].sort())
  })
})

describe('the pipeline changes in docs/consuming-kestrel-web.md', () => {
  const doc = readFileSync(fileURLToPath(new URL('../../../docs/consuming-kestrel-web.md', import.meta.url)), 'utf-8')

  function literalAt(key: string, firstEntry: string): unknown {
    const start = doc.indexOf(key + firstEntry)
    expect(start, key + firstEntry).toBeGreaterThan(-1)
    const open = start + key.length
    let depth = 0
    for (let index = open; index < doc.length; index += 1) {
      if (doc[index] === '{' || doc[index] === '[') depth += 1
      if (doc[index] === '}' || doc[index] === ']') depth -= 1
      if (depth === 0) {
        const literal: unknown = runInNewContext(`(${doc.slice(open, index + 1)})`)
        return literal
      }
    }
    throw new Error(`the literal after ${key} does not close`)
  }

  it('composes with definePreset when the exclude example of the guide is passed', () => {
    const exclude = literalAt('exclude: ', '["listNews"')
    expect(exclude).toEqual(['listNews', 'readNews'])
    const collections: Record<string, CollectionModel> = {
      ...DEFAULT_COLLECTIONS,
      news: { kind: 'multi', fields: { title: { type: 'text' } } },
    }
    const changes = { exclude: boundaryCast<PresetPipelineChanges['exclude']>(exclude, 'json') }
    const preset = definePreset({ modules: allModules, features: featureOrder, collections, ...changes })
    expect(preset.pipelines.map((pipeline) => pipeline.name)).not.toContain('listNews')
  })

  it('composes with definePreset when the override example of the guide is passed', () => {
    const overrides = boundaryCast<PresetPipelineChanges['overrides']>(
      literalAt('  overrides: ', '{\n    createPage'),
      'json',
    )
    expect(Object.keys(overrides ?? {})).toEqual(['createPage'])
    const overridden = definePreset({
      modules: allModules,
      features: featureOrder,
      collections: DEFAULT_COLLECTIONS,
      overrides,
    })
    const createPage = overridden.pipelines.find((pipeline) => pipeline.name === 'createPage')
    expect(createPage?.steps).toEqual(overrides?.createPage)
  })
})

describe("hidden blocks across the preset's feature matrix", () => {
  const status = { type: 'enum', options: ['draft', 'published'] }
  const matrixCollections: Record<string, CollectionModel> = {
    pages: {
      kind: 'multi',
      fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' }, status },
    },
    blog: {
      kind: 'multi',
      mount: true,
      fields: { slug: { type: 'slug' }, title: { type: 'text' }, body: { type: 'json' }, status },
    },
    news: { kind: 'multi', fields: { title: { type: 'text' }, body: { type: 'json' }, status } },
    notes: { kind: 'multi', fields: { title: { type: 'text' }, body: { type: 'json' } } },
    home: { kind: 'single', fields: { body: { type: 'json' }, status } },
    footer: { kind: 'single', fields: { body: { type: 'json' } } },
  }
  const matrixUi = {
    news: { hiddenBlocks: true },
    home: { editor: 'blocks' as const },
    footer: { editor: 'blocks' as const },
  }
  const publicReads: Record<string, readonly string[]> = {
    pages: ['listPages', 'readPage', 'resolvePage'],
    blog: ['listBlog', 'readBlog', 'resolveBlog'],
    news: ['listNews', 'readNews'],
    home: ['getHome'],
    footer: ['getFooter'],
  }
  const editorReads = [
    'listAllPages',
    'readAnyPage',
    'pageRevisions',
    'pageRevision',
    'listAllBlog',
    'readAnyBlog',
    'blogRevisions',
    'blogRevision',
    'listAllNews',
    'readAnyNews',
    'newsRevisions',
    'newsRevision',
    'getAnyHome',
    'getAnyFooter',
  ]
  const featureSets: readonly (readonly Feature[])[] = [
    [],
    featureOrder.filter((feature) => feature !== 'eventsQueue' && feature !== 'transfer'),
    featureOrder,
  ]
  const overrides: PresetPipelineChanges['overrides'] = {
    readPage: [
      'authn.identifyUser',
      'authz.require:pages.read',
      'content.get:pages?status=published',
      'site.omitHiddenBlocks:pages?field=body',
      'site.attachPaths:pages?reachable',
      'authz.fields:pages?shape=item',
    ],
  }

  for (const features of featureSets) {
    for (const changes of [{}, { overrides }] as const) {
      it(`leaves hidden blocks out of every public read of a block collection and out of no other pipeline (${features.length} features${'overrides' in changes ? ', with an override' : ''})`, () => {
        const composed = features.includes('presence')
          ? allModules
          : allModules.filter((entry) => entry.use !== '@michaelthielemann/kestrel-presence-memory')
        const modules = features.includes('eventsQueue')
          ? composed
          : [
              ...composed.filter(
                (entry) =>
                  entry.use !== '@michaelthielemann/kestrel-events-queue' &&
                  entry.use !== '@michaelthielemann/kestrel-delivery-static',
              ),
              { use: '@michaelthielemann/kestrel-delivery-static' },
              { use: '@michaelthielemann/kestrel-events-direct' },
            ]
        const checked = modules.map((entry) =>
          entry.use === '@michaelthielemann/kestrel-validate-jsonschema'
            ? {
                ...entry,
                config: {
                  schemas: { 'pages.body': 'x', 'redirects.rules': 'y', 'home.body': 'x', 'footer.body': 'x' },
                },
              }
            : entry,
        )
        const preset = definePreset({
          modules: checked,
          features,
          collections: matrixCollections,
          collectionsUi: matrixUi,
          ...changes,
        })
        const carriers = new Map(
          preset.pipelines.map((pipeline) => [
            pipeline.name,
            pipelineSteps(pipeline.steps).filter((step) => step.startsWith('site.omitHiddenBlocks:')),
          ]),
        )
        const expected = Object.entries(publicReads).flatMap(([collection, names]) =>
          names.map((name) => [name, [`site.omitHiddenBlocks:${collection}?field=body`]] as const),
        )
        for (const [name, steps] of expected) expect(carriers.get(name), name).toEqual(steps)
        for (const name of editorReads) expect(carriers.get(name) ?? [], name).toEqual([])
        const others = [...carriers].filter(
          ([name, steps]) => steps.length > 0 && !expected.some(([listed]) => listed === name),
        )
        expect(others).toEqual([])
      })
    }
  }
})
