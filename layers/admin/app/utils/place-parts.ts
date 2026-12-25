import { messageOf, type DisplayText } from './display-text'

/** The sentence of `text` cut at the names of its places; `null` where it names none. */
export function placeParts(text: DisplayText | null): { text: string, pointer?: string, locale?: string }[] | null {
  if (typeof text !== 'object' || !text?.places?.length) return null
  const message = messageOf(text)
  const parts: { text: string, pointer?: string, locale?: string }[] = []
  let from = 0
  for (const place of text.places) {
    const at = place.at ?? message.indexOf(place.label, from)
    if (at < 0) continue
    parts.push({ text: message.slice(from, at) }, { text: place.label, ...(place.pointer === undefined ? {} : { pointer: place.pointer }), ...(place.locale === undefined ? {} : { locale: place.locale }) })
    from = at + place.label.length
  }
  if (!parts.some((part) => part.pointer !== undefined || part.locale !== undefined)) return null
  parts.push({ text: message.slice(from) })
  return parts
}
