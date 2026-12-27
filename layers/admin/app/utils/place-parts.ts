import { beginsWith, linesOf, messageOf, placesOf, type DisplayText } from './display-text'
import type { PlaceLink } from './gap-places'

/** The sentence of `text` cut at the names of its places; `null` where it names none. */
export function placeParts(text: DisplayText | null): { text: string; pointer?: string; locale?: string }[] | null {
  if (typeof text !== 'object' || !text?.places?.length) return null
  const message = messageOf(text)
  const lines = linesOf(text)
  const parts: { text: string; pointer?: string; locale?: string }[] = []
  let from = 0
  for (const place of text.places.filter(({ label }) => !lines.some((line) => beginsWith(line, label)))) {
    const at = place.at ?? message.indexOf(place.label, from)
    if (at < 0) continue
    parts.push(
      { text: message.slice(from, at) },
      {
        text: place.label,
        ...(place.pointer === undefined ? {} : { pointer: place.pointer }),
        ...(place.locale === undefined ? {} : { locale: place.locale }),
      },
    )
    from = at + place.label.length
  }
  if (!parts.some((part) => part.pointer !== undefined || part.locale !== undefined)) return null
  parts.push({ text: message.slice(from) })
  return parts
}

/** An entry of `KestrelUiPlaceList`: a place by its name, with what is wrong there after it, or a line that names none. */
export interface ListedPlace {
  key?: string
  name?: string
  /** Whether the list leads to the place. */
  leads?: boolean
  /** The address of the place where it lies on another page. */
  href?: string
  text?: string
}

/** The lines of `text`, each cut after the place it begins with. */
export function linePlaces(text: DisplayText | null): { place?: PlaceLink; text: string }[] {
  if (text === null) return []
  const places = [...(placesOf(text).places ?? [])]
  return linesOf(text).map((line) => {
    const at = places.findIndex(({ label }) => beginsWith(line, label))
    const [place] = at < 0 ? [] : places.splice(at, 1)
    return place === undefined ? { text: line } : { place, text: line.slice(place.label.length) }
  })
}
