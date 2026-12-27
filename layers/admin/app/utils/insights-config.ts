import type { InsightsConfigVariable, InsightsManifest } from '#kestrel-admin/types/api'
import {
  configValueText,
  isConfigRedacted,
  configVariableMatches,
  effectiveConfigStatus,
  sortedModules,
} from '#kestrel-admin/utils/insights-format'

/** How a variable stands: a required value is missing, the default applies, or nothing needs doing. */
export type ConfigCategory = 'notOk' | 'default' | 'ok'

export type ConfigFilter = 'all' | ConfigCategory

export interface ConfigRow {
  module: string
  variable: InsightsConfigVariable
  category: ConfigCategory
}

const CATEGORY_ORDER: Record<ConfigCategory, number> = { notOk: 0, default: 1, ok: 2 }

export function configCategory(v: InsightsConfigVariable): ConfigCategory {
  const status = effectiveConfigStatus(v)
  if (status === 'default') return 'default'
  return status === 'missing' && v.required ? 'notOk' : 'ok'
}

/** Every variable of every module with its category, required values that are missing first, then active defaults, then the rest; each group by module and path. */
export function configRows(manifest: InsightsManifest): ConfigRow[] {
  const rows = sortedModules(manifest).flatMap((m) =>
    m.config.variables.map((variable) => ({ module: m.name, variable, category: configCategory(variable) })),
  )
  return rows.sort((a, b) => CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category])
}

export function configNotOkCount(manifest: InsightsManifest): number {
  return manifest.modules.reduce(
    (sum, m) => sum + m.config.variables.filter((v) => configCategory(v) === 'notOk').length,
    0,
  )
}

export function configCounts(rows: readonly ConfigRow[]): Record<ConfigFilter, number> {
  return {
    all: rows.length,
    notOk: rows.filter((r) => r.category === 'notOk').length,
    default: rows.filter((r) => r.category === 'default').length,
    ok: rows.filter((r) => r.category === 'ok').length,
  }
}

export function configRowMatches(row: ConfigRow, query: string, module: string): boolean {
  return (module === '' || row.module === module) && configVariableMatches(row.variable, row.module, query)
}

/** The value a variable was set to, or null when nothing was set: while the default applies the value in effect belongs to the default column. */
export function configSetText(v: InsightsConfigVariable): string | null {
  return effectiveConfigStatus(v) === 'default' ? null : configValueText(v)
}

/** Whether the default column has something to show: the value in effect while the default applies, the declared default otherwise. */
export function configHasDefault(v: InsightsConfigVariable): boolean {
  return effectiveConfigStatus(v) === 'default'
    ? v.value !== undefined || v.default !== undefined || isConfigRedacted(v)
    : v.default !== undefined
}
