import {
  RICHTEXT_FORMATS,
  type RichtextFieldDefOptions,
  type RichtextFormat,
  type RichtextHeadingLevel,
} from '#kestrel-core/app/types/kestrel'

export interface RichtextConfig {
  headings: readonly RichtextHeadingLevel[]
  formats: ReadonlySet<RichtextFormat>
}

const ALL_HEADINGS: readonly RichtextHeadingLevel[] = [1, 2, 3, 4, 5, 6]

/** The heading levels and formats a rich text field offers: everything without options, otherwise exactly the listed entries (the server refuses unknown ones at startup). */
export function resolveRichtextConfig(options: RichtextFieldDefOptions | undefined): RichtextConfig {
  const listed = options?.headings
  return {
    headings: listed ? ALL_HEADINGS.filter((level) => listed.includes(level)) : ALL_HEADINGS,
    formats: new Set(options?.formats ?? RICHTEXT_FORMATS),
  }
}
