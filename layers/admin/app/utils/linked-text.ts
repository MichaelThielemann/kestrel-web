import type { Translate } from '../actions/types'
import type { PlaceLink } from './gap-places'

const MARK = '\uE000'

/** A text with the places it names, each at its position, for `KestrelUiMessageLines` with `link-places`. */
export interface LinkedText {
  message: string
  places: PlaceLink[]
}

/** The text of `key` with `links` for the placeholders of the same names: the label is shown and leads to the pointer. */
export function linkedText(
  t: Translate,
  key: string,
  values: Record<string, string | number>,
  links: Record<string, { label: string; pointer: string }> = {},
): LinkedText {
  const marks = Object.fromEntries(Object.keys(links).map((name) => [name, `${MARK}${name}${MARK}`]))
  const places: PlaceLink[] = []
  let message = ''
  t(key, { ...values, ...marks })
    .split(MARK)
    .forEach((part, i) => {
      const link = i % 2 === 1 ? links[part] : undefined
      if (link) places.push({ ...link, at: message.length })
      message += link ? link.label : part
    })
  return { message, places }
}

/** The sentences one after the other, as one text. */
export function joinLinked(texts: readonly LinkedText[]): LinkedText {
  return texts.reduce(
    (all, { message, places }) => {
      const offset = all.message === '' ? 0 : all.message.length + 1
      return {
        message: offset === 0 ? message : `${all.message} ${message}`,
        places: [...all.places, ...places.map((place) => ({ ...place, at: (place.at ?? 0) + offset }))],
      }
    },
    { message: '', places: [] },
  )
}
