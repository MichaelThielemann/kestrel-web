import { requestIdOf, responseForRun, type RunResult } from '@michaelthielemann/kestrel'
import fieldTypes from '#kestrel/field-types'
import bundledSchemas from '#kestrel/schemas'
import logger from '#kestrel/consumer-logger'
import collectionsUi from '~~/shared/collections-ui'
import { contentTypes, defaultLocale, features, locales, prefixPrimary } from '~~/shared/model'
import { customFieldTypes } from '../../../collections-ui'
import { getKestrel, getKestrelState } from '../../plugins/kestrel'
import { accessLists, probeDetailsSetting } from '../../plugins/access'
import { askedFieldAccess } from '../../utils/field-access'
import { partialSchema } from '../../utils/partial-schema'
import { reportScopesOf } from '../../utils/report-scope'
import { fieldSchemasOf } from '../../utils/bundled-schemas'
import { bootFailure } from '../../utils/boot-failure'
import { logSchemaOutcome, SCHEMA_PIPELINE } from '../../utils/schema-log'
import {
  anonymousOf,
  bulkMaxEntriesOf,
  dataFallbackOf,
  dataOf,
  llmsFullOf,
  maxCascadeOf,
  revisionsKeptOf,
  robotsOf,
  robotsPolicyOf,
  schemaFromRun,
  searchOf,
  sitemapOf,
  siteRoutesOf,
  trashRetentionOf,
} from '../../utils/admin-schema'
import { workflowsOf, workingCopyRulesOf } from '../../utils/workflows'
import config from '~~/kestrel.config'

const TRIGGER_NAME = 'GET /admin/schema'

export default defineEventHandler((event) => {
  const begin = performance.now()
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(getRequestHeaders(event))) {
    if (typeof value === 'string') headers[key.toLowerCase()] = value
  }
  const { ip } = accessLists().resolve(event.node.req)
  const request = {
    requestId: requestIdOf(headers['x-request-id']),
    method: event.method,
    path: getRequestURL(event).pathname,
    begin,
    ip,
  }

  return logSchemaOutcome(logger, request, async (outcome) => {
    const kestrel = await getKestrel().catch(() => undefined)
    if (kestrel === undefined) throw createError(bootFailure(getKestrelState(), probeDetailsSetting()))

    const run = await kestrel.run(SCHEMA_PIPELINE, {
      trigger: { kind: 'http', name: TRIGGER_NAME },
      headers,
      ...(ip === undefined ? {} : { ip }),
    })
    const refuse = (failed: RunResult) => {
      const response = responseForRun(failed)
      outcome.runId = failed.runId
      outcome.status = response.status
      if (failed.error !== undefined) outcome.reason = failed.error
      setResponseStatus(event, response.status)
      setResponseHeaders(event, response.headers)
      return response.body
    }
    outcome.runId = run.runId
    if (run.status >= 400) return refuse(run)

    const described = kestrel.describe()
    const schema = schemaFromRun(run, {
      collectionsUi,
      features,
      prefixPrimary,
      siteRoutes: siteRoutesOf(config.modules),
      locales,
      defaultLocale,
      customTypes: customFieldTypes(contentTypes, fieldTypes),
      fieldSchemas: fieldSchemasOf(config.modules, bundledSchemas),
      collections: contentTypes,
      maxCascade: maxCascadeOf(config.modules),
      bulkMaxEntries: bulkMaxEntriesOf(config.modules),
      revisionsKept: revisionsKeptOf(config.modules),
      trashRetention: trashRetentionOf(config.modules),
      llmsFull: llmsFullOf(config.modules),
      search: searchOf(config.modules),
      data: dataOf(config.modules),
      dataFallback: dataFallbackOf(config.modules),
      anonymous: anonymousOf(config.modules),
      robots: robotsOf(config.modules),
      robotsPolicy: robotsPolicyOf(config.modules, process.env),
      sitemap: sitemapOf(config.modules),
      triggers: described.triggers.http,
      pipelines: described.pipelines,
      workflows: workflowsOf(config.modules, contentTypes),
      workingCopies: workingCopyRulesOf(config.modules, contentTypes),
    })

    if (schema.status === 200) {
      const ask = (pipeline: string) =>
        kestrel.run(pipeline, {
          trigger: { kind: 'http', name: TRIGGER_NAME },
          headers,
          ...(ip === undefined ? {} : { ip }),
        })
      const scoped = new Set(described.pipelines.map((pipeline) => pipeline.name))
      const reports = await reportScopesOf(scoped, ask)
      if (reports !== undefined) schema.body.reports = reports
      if (scoped.has('me')) {
        const seen = await askedFieldAccess(config.modules, () => ask('me'))
        if ('failed' in seen) return refuse(seen.failed)
        schema.body = partialSchema(schema.body, seen.access)
      }
    }

    outcome.status = schema.status
    setResponseStatus(event, schema.status)
    setResponseHeaders(event, {
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-kestrel-run-id': run.runId,
    })
    return schema.body
  })
})
