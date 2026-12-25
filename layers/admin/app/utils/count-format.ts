const formats = new Map<string, Intl.NumberFormat>()

/** A whole number with the group separators of `lang`: "2.300" in German. */
export function formatCount(n: number, lang: string): string {
  let format = formats.get(lang)
  if (format === undefined) {
    try {
      format = new Intl.NumberFormat(lang)
    } catch {
      format = new Intl.NumberFormat('en')
    }
    formats.set(lang, format)
  }
  return format.format(n)
}
