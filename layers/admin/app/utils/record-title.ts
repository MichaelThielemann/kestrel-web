import { titleText } from '#kestrel-core/app/utils/title-text'


/** The key of a collection's title field: `title` when it is a text or rich text field, otherwise the first text field. */
export function titleKeyOf(fields: Record<string, { type: string }>): string | undefined {
  const entries = Object.entries(fields)
  return (entries.find(([key, field]) => key === 'title' && (field.type === 'text' || field.type === 'richtext')) ?? entries.find(([, field]) => field.type === 'text'))?.[0]
}

export function recordTitle(fields: Record<string, { type: string }>, values: Record<string, unknown>): string {
  const key = titleKeyOf(fields)
  if (key === undefined) return ''
  const v = values[key]
  return titleText(v).trim()
}
