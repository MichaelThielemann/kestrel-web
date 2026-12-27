import type { Rule } from '@michaelthielemann/kestrel-upgrade/plugin'
import { checkPreset } from '../pipelines/checkPreset'
import { isKnownTimeZone } from '../time-zone'
import { layerProjectData } from './load'
import { docsAnchor, presetOptionsCast } from './ruleHelpers'

const RULE = 'config/cron-time-zone'

interface CronTrigger {
  cron: string
  pipeline: string
}

function cronTriggers(triggers: readonly object[]): CronTrigger[] {
  return triggers.flatMap((trigger) =>
    'cron' in trigger &&
    typeof trigger.cron === 'string' &&
    'pipeline' in trigger &&
    typeof trigger.pipeline === 'string'
      ? [{ cron: trigger.cron, pipeline: trigger.pipeline }]
      : [],
  )
}

function minutesOf(field: string): Set<number> {
  const minutes = new Set<number>()
  for (const part of field.split(',')) {
    const [range = '', step] = part.split('/')
    const [from, to] = range === '*' ? ['0', '59'] : range.split('-')
    for (
      let minute = Number(from);
      minute <= Number(to ?? (step === undefined ? from : 59));
      minute += Number(step ?? 1)
    )
      minutes.add(minute)
  }
  return minutes
}

function minuteOffsets(zone: string): number[] {
  if (!isKnownTimeZone(zone)) return []
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, minute: 'numeric' })
  return [Date.UTC(2027, 0, 1), Date.UTC(2027, 6, 1)].map((time) => Number(format.format(time)) % 60)
}

function dependsOnTheZone(expression: string, siteZone: string | undefined): boolean {
  const [minute = '*', ...rest] = expression.trim().split(/\s+/)
  if (rest.some((field) => field !== '*')) return true
  const minutes = minutesOf(minute)
  return (
    siteZone !== undefined &&
    minuteOffsets(siteZone).some((offset) => [...minutes].some((value) => !minutes.has((value + offset) % 60)))
  )
}

/**
 * A project's own cron triggers, those `definePreset()`'s `schedules` changes included, while its config names no
 * `cron.timezone`: they are read in the site time zone, so they move against a server in another zone.
 */
export const cronTimeZoneRule: Rule = {
  id: RULE,
  since: '4.0.0',
  check(ctx) {
    const { config } = ctx.project.input
    const data = layerProjectData(ctx.project)
    if (data?.projectCronTimeZone !== undefined) return []
    const options = presetOptionsCast(ctx)
    const defaults =
      options === undefined
        ? []
        : cronTriggers(checkPreset({ ...options, overrides: {}, schedules: {} }).preset.triggers)
    const own = cronTriggers(config.triggers).filter(
      (trigger) =>
        dependsOnTheZone(trigger.cron, data?.siteTimeZone) &&
        !defaults.some((known) => known.cron === trigger.cron && known.pipeline === trigger.pipeline),
    )
    if (own.length === 0) return []
    const list = own.map((trigger) => `"${trigger.cron}" (${trigger.pipeline})`).join(', ')
    return [
      {
        id: RULE,
        rule: RULE,
        severity: 'warning',
        tier: 'source',
        where: {},
        message: `with a site time zone (public.kestrelTimeZone) these cron triggers are read in it, where 3.x read them in the time zone of the server: ${list}. They move by the difference, for Europe/Berlin on a server in UTC to one hour earlier in winter and two in summer. In a zone with daylight saving time, a time in the hour the clock skips does not run that day and a time in the repeated hour runs twice; in Europe/Berlin both lie between 02:00 and 03:00`,
        suggestion:
          'check each time against the site time zone and move one that falls into the clock change; cron: { timezone: "UTC" } in kestrel.config.ts keeps every schedule on UTC',
        fix: { kind: 'manual' },
        docs: docsAnchor('config-cron-time-zone'),
      },
    ]
  },
}
