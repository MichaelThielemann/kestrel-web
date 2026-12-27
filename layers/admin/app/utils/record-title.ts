import { titleText } from '#kestrel-core/app/utils/title-text'

/** The key that names an entry: `title` when it is a text or rich text field, otherwise the first text field, otherwise `slug` where the account sees no `title`. */
export function titleKeyOf(fields: Record<string, { type: string }>): string | undefined {
  const entries = Object.entries(fields)
  const text = (entries.find(
    ([key, field]) => key === 'title' && (field.type === 'text' || field.type === 'richtext'),
  ) ?? entries.find(([, field]) => field.type === 'text'))?.[0]
  return text ?? (!Object.hasOwn(fields, 'title') && Object.hasOwn(fields, 'slug') ? 'slug' : undefined)
}

/** The name in `values` under the key `titleKeyOf` found, as one line of text; empty without a key or a name. */
export function titleOf(key: string | undefined, values: Record<string, unknown>): string {
  return key === undefined ? '' : titleText(values[key]).trim()
}

export function recordTitle(fields: Record<string, { type: string }>, values: Record<string, unknown>): string {
  return titleOf(titleKeyOf(fields), values)
}
