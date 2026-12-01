import { RICHTEXT_FORMATS, type RichtextFormat, type RichtextHeadingLevel } from '#kestrel-core/app/types/kestrel'

export interface RichtextConfig {
  headings: readonly RichtextHeadingLevel[]
  formats: ReadonlySet<RichtextFormat>
}

const ALL_HEADINGS: readonly RichtextHeadingLevel[] = [1, 2, 3, 4, 5, 6]

function isFormat(value: unknown): value is RichtextFormat {
  return RICHTEXT_FORMATS.some((format) => format === value)
}

/** Reads the options of a `richtext` field defensively: an absent or malformed list keeps the full set, a valid list limits it to its known entries. */
export function resolveRichtextConfig(options: unknown): RichtextConfig {
  const raw: object = typeof options === 'object' && options !== null ? options : {}
  const headingsRaw: unknown = Reflect.get(raw, 'headings')
  const formatsRaw: unknown = Reflect.get(raw, 'formats')
  const headings = Array.isArray(headingsRaw)
    ? ALL_HEADINGS.filter((level) => headingsRaw.some((entry: unknown) => entry === level))
    : ALL_HEADINGS
  const formats = Array.isArray(formatsRaw)
    ? new Set<RichtextFormat>(formatsRaw.filter(isFormat))
    : new Set<RichtextFormat>(RICHTEXT_FORMATS)
  return { headings, formats }
}
