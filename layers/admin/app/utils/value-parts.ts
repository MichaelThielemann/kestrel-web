/** The admin's words for the parts of the SEO area, as its form labels them. */
export const SEO_LABELS: Readonly<Record<string, string>> = {
  title: 'seo.metaTitle',
  description: 'seo.metaDescription',
  noindex: 'seo.noindexLabel',
}

/** The catalog key of the label of one SEO part; the search of the website adds itself to the noindex control. */
export function seoLabelKey(part: string, searched: boolean): string | undefined {
  return part === 'noindex' && searched ? 'seo.noindexLabelSearch' : SEO_LABELS[part]
}

/** Whether a record is the stored value of a link field. */
export function isLinkValue(value: Record<string, unknown>): boolean {
  return value.type === 'internal' || value.type === 'external' || value.type === 'email' || value.type === 'tel'
}

/** One part of a link and the text it shows; `target` is the entry an internal link leads to. */
export interface LinkPart {
  part: 'target' | 'url' | 'email' | 'tel' | 'hash' | 'label'
  text: string
}

const STRING_PARTS = ['url', 'email', 'tel', 'hash', 'label'] as const

/** The set parts of a link, the entry an internal link leads to first, named through `targetName`. */
export function linkParts(value: Record<string, unknown>, targetName: (id: string) => string): LinkPart[] {
  const target: LinkPart[] =
    value.type === 'internal' && typeof value.id === 'string' ? [{ part: 'target', text: targetName(value.id) }] : []
  return [
    ...target,
    ...STRING_PARTS.flatMap((part): LinkPart[] => {
      const text = value[part]
      return typeof text === 'string' && text !== '' ? [{ part, text }] : []
    }),
  ]
}
