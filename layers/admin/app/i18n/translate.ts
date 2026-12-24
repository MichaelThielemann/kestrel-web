import type { Catalog } from './define'
import { textOf } from '#kestrel-core/text-of'

export function interpolate(template: string, params?: Record<string, unknown>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (m: string, k: string) => (params[k] != null ? textOf(params[k]) : m))
}

export function translate(catalog: Catalog, fallback: Catalog, key: string, params?: Record<string, unknown>): string {
  return interpolate(catalog[key] ?? fallback[key] ?? key, params)
}
