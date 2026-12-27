import { boundaryCast } from '#kestrel/cast'
import type { Localized } from '#kestrel-admin/types/kestrel'

/** What the pattern rules of a field allow, in the words of the website. */
export function patternDescriptions(field: object): Localized[] {
  const { options } = boundaryCast<{ options?: { rules?: unknown } }>(field, 'host')
  const rules = options?.rules
  if (!Array.isArray(rules)) return []
  return boundaryCast<({ description?: Localized } | string)[]>(rules, 'json').flatMap((rule) =>
    typeof rule === 'string' || rule.description === undefined ? [] : [rule.description],
  )
}

/** The built-in rules of a field whose form an editor has to know before typing. */
export function namedRules(field: object): ('email' | 'url')[] {
  const { options } = boundaryCast<{ options?: { rules?: unknown } }>(field, 'host')
  const rules: unknown = options?.rules
  if (!Array.isArray(rules)) return []
  return (['email', 'url'] as const).filter((rule) => rules.includes(rule))
}
