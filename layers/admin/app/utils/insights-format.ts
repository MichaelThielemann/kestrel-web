import type {
  InsightsConfigVariable,
  InsightsManifest,
  InsightsModule,
  InsightsPipeline,
  InsightsPipelineStats,
  InsightsStats,
  InsightsStep,
} from '#kestrel-admin/types/api'

export type InsightsConfigStatus = 'set' | 'default' | 'missing'

export function effectiveConfigStatus(v: InsightsConfigVariable): InsightsConfigStatus {
  return v.status ?? (v.set ? 'set' : 'missing')
}

export function isConfigRedacted(v: InsightsConfigVariable): boolean {
  return v.redacted === true || v.secret
}

export function configSourceLabel(source: string, t: (key: string) => string): string {
  const key = `insights.source.${source}`
  const label = t(key)
  return label === key ? source.charAt(0).toUpperCase() + source.slice(1) : label
}

export function formatConfigValue(value: unknown): string | null {
  if (value === undefined || value === null) return null
  const json = JSON.stringify(value)
  return json === undefined ? null : json
}

export function configValueText(v: InsightsConfigVariable): string | null {
  if (isConfigRedacted(v)) return null
  return formatConfigValue(v.value)
}

export function configDefaultText(v: InsightsConfigVariable): string | null {
  if (isConfigRedacted(v)) return null
  return formatConfigValue(v.default)
}

export function configVariableMatches(v: InsightsConfigVariable, moduleName: string, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (moduleName.toLowerCase().includes(q)) return true
  if (v.path.toLowerCase().includes(q)) return true
  const value = configValueText(v)
  return value !== null && value.toLowerCase().includes(q)
}

type MeasureUnit = 'day' | 'hour' | 'minute' | 'second' | 'millisecond' | 'megabyte' | 'gigabyte'

const unitFormats = new Map<string, Intl.NumberFormat>()

function formatUnit(lang: string, value: number, unit: MeasureUnit, unitDisplay: 'short' | 'long' = 'short'): string {
  const key = `${lang}/${unit}/${unitDisplay}`
  let format = unitFormats.get(key)
  if (format === undefined) {
    const options = { style: 'unit', unit, unitDisplay, maximumFractionDigits: 1 } as const
    try {
      format = new Intl.NumberFormat(lang, options)
    } catch {
      format = new Intl.NumberFormat('en', options)
    }
    unitFormats.set(key, format)
  }
  return format.format(value)
}

/** A duration in the short unit forms of `lang`; without `lang` in English, so the output does not depend on the browser. */
export function formatMs(ms: number, lang = 'en'): string {
  if (ms < 1000) return formatUnit(lang, Math.max(Math.round(ms), 0), 'millisecond')
  if (ms < 60000) return formatUnit(lang, Math.round(ms / 100) / 10, 'second')
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  return `${formatUnit(lang, minutes, 'minute')} ${formatUnit(lang, seconds, 'second')}`
}

/** A configured span in words, in the largest of hours, minutes and seconds that gives a whole number: "24 hours", "90 minutes". */
export function formatSpan(seconds: number, lang: string): string {
  if (seconds % 3600 === 0) return formatUnit(lang, seconds / 3600, 'hour', 'long')
  if (seconds % 60 === 0) return formatUnit(lang, seconds / 60, 'minute', 'long')
  return formatUnit(lang, seconds, 'second', 'long')
}

export function formatUptime(ms: number, lang: string): string {
  const totalMinutes = Math.floor(ms / 60000)
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${formatUnit(lang, days, 'day')} ${formatUnit(lang, hours, 'hour')}`
  if (hours > 0) return `${formatUnit(lang, hours, 'hour')} ${formatUnit(lang, minutes, 'minute')}`
  return formatUnit(lang, minutes, 'minute')
}

export function moduleConfigSummary(m: InsightsModule): { set: number; total: number; missingRequired: string[] } {
  const variables = m.config.variables
  const set = variables.filter((v) => v.set).length
  const missingRequired = variables
    .filter((v) => v.required && effectiveConfigStatus(v) === 'missing')
    .map((v) => v.path)
  return { set, total: variables.length, missingRequired }
}

export function pipelinesUsingModule(manifest: InsightsManifest, moduleName: string): InsightsPipeline[] {
  return manifest.pipelines.filter((p) => p.steps.some((s) => s.module === moduleName))
}

export interface InsightsTriggerRef {
  kind: 'http' | 'event' | 'cron'
  label: string
}

export function triggersOf(manifest: InsightsManifest, pipeline: string): InsightsTriggerRef[] {
  const http = manifest.triggers.http
    .filter((t) => t.pipeline === pipeline)
    .map((t) => ({ kind: 'http' as const, label: `${t.method} ${t.path}` }))
  const events = manifest.triggers.events
    .filter((t) => t.pipeline === pipeline)
    .map((t) => ({ kind: 'event' as const, label: t.event }))
  const crons = manifest.triggers.crons
    .filter((t) => t.pipeline === pipeline)
    .map((t) => ({ kind: 'cron' as const, label: t.expression }))
  return [...http, ...events, ...crons]
}

export function stepsOfModule(manifest: InsightsManifest, moduleName: string): InsightsStep[] {
  return manifest.steps.filter((s) => s.module === moduleName)
}

export function pipelineStatsByName(stats: InsightsStats | null): Map<string, InsightsPipelineStats> {
  return new Map((stats?.pipelines ?? []).map((p) => [p.name, p]))
}

export function sortedModules(manifest: InsightsManifest): InsightsModule[] {
  return [...manifest.modules].sort((a, b) => a.name.localeCompare(b.name))
}

export function moduleRoute(name: string): string {
  return `/admin/insights/modules/${name.split('/').map(encodeURIComponent).join('/')}`
}

const shareFormats = new Map<string, Intl.NumberFormat>()

/** A stretch of time to the minute, or in seconds below one. */
export function formatStretch(ms: number, lang: string): string {
  return ms < 60_000 ? formatMs(ms, lang) : formatUptime(ms, lang)
}

/** A fraction in percent: 0.873 as "87 %", with one decimal below 10 % unless `whole` asks for none, as for a column of figures. */
export function formatShare(share: number, lang: string, whole = false): string {
  const digits = share < 0.1 && !whole ? 1 : 0
  const key = `${lang}/${digits}`
  let format = shareFormats.get(key)
  if (format === undefined) {
    const options = { style: 'percent', maximumFractionDigits: digits } as const
    try {
      format = new Intl.NumberFormat(lang, options)
    } catch {
      format = new Intl.NumberFormat('en', options)
    }
    shareFormats.set(key, format)
  }
  return format.format(share)
}

/** Memory in whole MB, from 1024 MB on in GB with one decimal: a figure to compare with a limit, not a file size. */
export function formatMemory(bytes: number, lang: string): string {
  const mb = bytes / (1024 * 1024)
  return mb < 1024 ? formatUnit(lang, Math.round(mb), 'megabyte') : formatUnit(lang, mb / 1024, 'gigabyte')
}
