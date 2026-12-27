import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { conditionFields } from '#kestrel-core/condition'
import type { HiddenField, ValuePath } from '#kestrel-core/held-references'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'

/** The JSON Pointer of `path`. */
export const pointerOf = (path: ValuePath) =>
  path.map((part) => `/${String(part).replaceAll('~', '~0').replaceAll('/', '~1')}`).join('')
export const tokensOf = (pointer: string) =>
  pointer
    .split('/')
    .slice(1)
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))

/** The label of the field `name` in the admin language, or its name in words where it has none. */
export const labelOf = (field: SerializedField | undefined, name: string, lang: string) =>
  resolveLocalized(field?.label, lang) ?? humanizeFieldName(name)

/** The labels of the fields that decide whether `hidden` is on screen. */
export function hidingFields({ field, beside }: HiddenField, lang: string): string[] {
  return [...new Set(field.condition ? conditionFields(field.condition) : [])].map((name) =>
    labelOf(beside[name], name, lang),
  )
}

function shownDecider(
  { field, beside, values }: HiddenField,
  passed: readonly SerializedField[] = [],
): string | undefined {
  const names = field.condition ? conditionFields(field.condition) : []
  const shown = names.find((name) => beside[name] && isFieldVisible(beside[name], values))
  if (shown !== undefined) return shown
  for (const name of names) {
    const next = beside[name]
    if (!next || passed.includes(next)) continue
    const found = shownDecider({ path: [name], field: next, beside, values }, [...passed, next])
    if (found !== undefined) return found
  }
  return undefined
}

/** Where a link to `hidden` leads: to the field beside it that decides on it; where none is on screen, to its row or block, and for a field of the document itself to that field. */
export function pastHidden(hidden: HiddenField): string {
  const { path } = hidden
  const decider = shownDecider(hidden)
  if (decider !== undefined) return pointerOf([...path.slice(0, -1), decider])
  return pointerOf(path.length > 1 ? path.slice(0, path.at(-2) === 'props' ? -2 : -1) : path)
}
