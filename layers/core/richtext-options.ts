import { RICHTEXT_FORMATS } from './app/types/kestrel'

const LEVELS: readonly unknown[] = [1, 2, 3, 4, 5, 6]

/** The first problem in the `headings` and `formats` options of a rich text field, or `undefined` when they are valid. Unknown entries are an error, since an editor that silently ignored them would strip content on the next save. */
export function richtextOptionsProblem(options: unknown): string | undefined {
  if (options === undefined || options === null) return undefined
  if (typeof options !== 'object' || Array.isArray(options))
    return `options must be an object, got ${JSON.stringify(options)}`
  const headings: unknown = Reflect.get(options, 'headings')
  if (headings !== undefined) {
    if (!Array.isArray(headings)) return `"headings" must be an array of levels 1 to 6, got ${JSON.stringify(headings)}`
    for (const level of headings) {
      if (!LEVELS.includes(level))
        return `"headings" names ${JSON.stringify(level)}, which is not a heading level; use the numbers 1 to 6`
    }
  }
  const formats: unknown = Reflect.get(options, 'formats')
  if (formats !== undefined) {
    if (!Array.isArray(formats)) return `"formats" must be an array of format names, got ${JSON.stringify(formats)}`
    for (const format of formats) {
      if (!RICHTEXT_FORMATS.some((known) => known === format)) {
        return `"formats" names ${JSON.stringify(format)}, which is not a format; use one of ${RICHTEXT_FORMATS.join(', ')}`
      }
    }
  }
  return undefined
}
