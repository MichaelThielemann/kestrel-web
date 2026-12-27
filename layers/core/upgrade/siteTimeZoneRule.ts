import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { SourceRule, SourceRuleContext } from '@michaelthielemann/kestrel-upgrade/plugin'
import { BLOCKS_DIR } from '../modules/blocks/scan'
import { FIELD_TYPES_ENTRY } from '../modules/consumer-entries/field-types-entry'
import { docsAnchor } from './ruleHelpers'

const RULE = 'config/site-time-zone'
const MODEL_FILES = ['shared/model.ts', 'kestrel.config.ts']
const ENV_FILES = ['.env', '.env.production']
const MODEL_DATE = /:\s*["'](?:date|dateRange)["']/
const STORED_AS_DATE = /storage\s*:\s*["']date["']/
const DATETIME_CALL = /(?<![\w$])datetimeField\s*\(/
const RANGE_CALL = /(?<![\w$])dateRangeField\s*\(/g
const TIME_RANGE_CALL = /(?<![\w$])dateRangeField\s*\(\s*\{(?:[^{}]|\{[^{}]*\})*?\bmode\s*:\s*["']time["']/g
const SETTING = /(?<![\w$])(?:kestrelTimeZone|NUXT_PUBLIC_KESTREL_TIME_ZONE)(?![\w$])/

function blockFiles(dir: string): string[] {
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return entries.flatMap((entry) =>
    entry.isDirectory()
      ? blockFiles(join(dir, entry.name))
      : entry.name.endsWith('.vue')
        ? [join(dir, entry.name)]
        : [],
  )
}

function readsDates(source: string): boolean {
  if (DATETIME_CALL.test(source)) return true
  return (source.match(RANGE_CALL)?.length ?? 0) > (source.match(TIME_RANGE_CALL)?.length ?? 0)
}

function dateSources(ctx: SourceRuleContext): string[] {
  const found: string[] = []
  for (const file of MODEL_FILES) if (MODEL_DATE.test(ctx.readFile(join(ctx.root, file)) ?? '')) found.push(file)
  if (STORED_AS_DATE.test(ctx.readFile(join(ctx.root, FIELD_TYPES_ENTRY)) ?? '')) found.push(FIELD_TYPES_ENTRY)
  for (const file of blockFiles(join(ctx.root, BLOCKS_DIR)))
    if (readsDates(ctx.readFile(file) ?? '')) found.push(relative(ctx.root, file))
  return found
}

/**
 * A project with date fields that names no site time zone in `nuxt.config.ts` or an `.env` file: the server now
 * refuses to start without one. A warning, since a zone set only in the deployment environment is invisible here.
 */
export const siteTimeZoneRule: SourceRule = {
  id: RULE,
  since: '4.0.0',
  needs: 'source',
  check(ctx) {
    if (['nuxt.config.ts', ...ENV_FILES].some((file) => SETTING.test(ctx.readFile(join(ctx.root, file)) ?? '')))
      return []
    const sources = dateSources(ctx)
    if (sources.length === 0) return []
    return [
      {
        id: RULE,
        rule: RULE,
        severity: 'warning',
        tier: 'source',
        where: {},
        message: `${sources.join(', ')} declare date fields, and no site time zone is set in nuxt.config.ts or an .env file; the server refuses to start without one`,
        suggestion:
          'set runtimeConfig.public.kestrelTimeZone in nuxt.config.ts, or NUXT_PUBLIC_KESTREL_TIME_ZONE in every environment, to the IANA zone your editors enter dates in, such as "Europe/Berlin"',
        fix: { kind: 'manual' },
        docs: docsAnchor('config-site-time-zone'),
      },
    ]
  },
}
