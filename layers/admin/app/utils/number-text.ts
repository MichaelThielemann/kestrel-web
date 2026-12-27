/** Why a typed text gives no number: it is none, or storing it would change it. */
export type NumberProblem = 'unreadable' | 'tooLarge' | 'tooPrecise'

/** What a typed text stands for: a number, `null` for an empty text, or why it is neither. */
export type NumberReading = { value: number | null } | { problem: NumberProblem }

const SPACES = '[ \\u00a0\\u202f\\u2009]'
const APOSTROPHES = "['’]"

function decimalSign(lang: string): string {
  try {
    return (
      new Intl.NumberFormat(`${lang}-u-nu-latn`).formatToParts(1.5).find((part) => part.type === 'decimal')?.value ??
      '.'
    )
  } catch {
    return '.'
  }
}

function digitsOf(text: string, signs: readonly string[]): string | null {
  if (/^\d+$/.test(text)) return text
  const grouped = signs.some((sign) => new RegExp(`^[1-9]\\d{0,2}(?:${sign}\\d{3})+$`).test(text))
  return grouped ? text.replace(/\D/g, '') : null
}

function canonicalOf(body: string, decimal: string): string | null {
  const other = decimal === ',' ? '.' : ','
  const spaced = [SPACES, APOSTROPHES]
  const grouping = [`\\${other}`, ...spaced]
  if (body.includes(decimal)) {
    const [whole = '', fraction = '', ...more] = body.split(decimal)
    const digits = whole === '' ? '' : digitsOf(whole, grouping)
    if (more.length > 0 || digits === null || !/^\d*$/.test(fraction) || digits + fraction === '') return null
    return `${digits || '0'}.${fraction}`
  }
  const digits = digitsOf(body, grouping)
  if (digits !== null) return digits
  const [whole = '', fraction = '', ...more] = body.split(other)
  const before = digitsOf(whole, spaced)
  return more.length === 0 && before !== null && /^\d+$/.test(fraction) ? `${before}.${fraction}` : null
}

function significant(written: string): string {
  const [mantissa = '', exponent = '0'] = written.toLowerCase().split('e')
  const [whole = '', fraction = ''] = mantissa.replace(/^[+-]/, '').split('.')
  const all = whole + fraction
  const leading = all.replace(/^0+/, '')
  if (leading === '') return '0'
  return `${leading.replace(/(?<!0)0+$/, '')}@${whole.length - (all.length - leading.length) + Number(exponent)}`
}

const keepsDigits = (written: string, value: number): boolean =>
  Number.isFinite(value) && significant(written) === significant(String(value))

/**
 * Reads a number in the notation of the language `lang`. The language's decimal sign is always the decimal sign; the
 * other of point and comma groups thousands where the groups fit and is the decimal sign where they do not.
 */
export function readNumberText(text: string, lang: string): NumberReading {
  const trimmed = text.trim()
  if (trimmed === '') return { value: null }
  const [, sign = '', body = '', exponent] = /^([+\-−]?)(.*?)(?:[eE]([+\-−]?\d+))?$/.exec(trimmed) ?? []
  const digits = canonicalOf(body, decimalSign(lang))
  if (digits === null) return { problem: 'unreadable' }
  const minus = (part: string) => part.replace('−', '-')
  const canonical = `${minus(sign)}${digits}${exponent === undefined ? '' : `e${minus(exponent)}`}`
  const value = Number(canonical)
  if (Math.abs(value) > Number.MAX_SAFE_INTEGER) return { problem: 'tooLarge' }
  return keepsDigits(canonical, value) ? { value: value + 0 } : { problem: 'tooPrecise' }
}

/** A number in the notation of the language `lang`, without thousands separators; `''` for no number. */
export function writeNumberText(value: number | null | undefined, lang: string): string {
  if (value === null || value === undefined) return ''
  const decimal = decimalSign(lang)
  const plain = String(value).replace('.', decimal)
  try {
    const written = new Intl.NumberFormat(`${lang}-u-nu-latn`, {
      useGrouping: false,
      maximumFractionDigits: 20,
    }).format(value)
    const read = readNumberText(written, lang)
    return 'value' in read && read.value === value ? written : plain
  } catch {
    return plain
  }
}

/** Whether a number written in the JSON text would be stored with other digits. */
export function roundsJsonNumbers(json: string): boolean {
  const tokens = json.match(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g) ?? []
  return tokens.some((token) => !token.startsWith('"') && !keepsDigits(token, Number(token)))
}
