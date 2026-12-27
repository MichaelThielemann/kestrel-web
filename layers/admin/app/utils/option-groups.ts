import type { FieldOption } from './field-component'

export interface OptionGroup {
  label: string | null
  options: FieldOption[]
}

/** Gathers options under their group heading in order of first appearance; options without a group lead the list. */
export function groupOptions(options: FieldOption[]): OptionGroup[] {
  const ungrouped: FieldOption[] = []
  const named = new Map<string, FieldOption[]>()
  for (const o of options) {
    if (!o.group) ungrouped.push(o)
    else named.set(o.group, [...(named.get(o.group) ?? []), o])
  }
  return [
    ...(ungrouped.length ? [{ label: null, options: ungrouped }] : []),
    ...[...named].map(([label, list]) => ({ label, options: list })),
  ]
}
