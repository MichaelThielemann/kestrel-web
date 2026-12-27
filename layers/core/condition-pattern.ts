import { PatternError, compilePattern } from '@michaelthielemann/kestrel-validate-jsonschema/patterns'

/** A valid JavaScript pattern that RE2 cannot check with the same meaning; the message is the part it cannot state. */
export class UntranslatablePattern extends Error {}

/** Every form of a JavaScript pattern that {@link re2Pattern} tells apart, as the source that reads it; the first match counts. */
export const PATTERN_FORMS = {
  braced: String.raw`\\u\{(?<braced>[\da-fA-F]+)\}`,
  pair: String.raw`\\u(?<high>[dD][89abAB][\da-fA-F]{2})\\u(?<low>[dD][c-fC-F][\da-fA-F]{2})`,
  unit: String.raw`\\u(?<unit>[\da-fA-F]{4})`,
  byte: String.raw`\\x(?<byte>[\da-fA-F]{2})`,
  control: String.raw`\\c(?<control>[a-zA-Z])`,
  property: String.raw`\\[pP]\{[^}]*\}`,
  namedReference: String.raw`\\k<[^>]*>`,
  numberedReference: String.raw`\\[1-9]`,
  nul: String.raw`\\0`,
  space: String.raw`\\s`,
  nonSpace: String.raw`\\S`,
  boundary: String.raw`\\b`,
  nonBoundary: String.raw`\\B`,
  digitOrWord: String.raw`\\[dw]`,
  whitespaceLetter: String.raw`\\[fnrtv]`,
  identity: String.raw`\\.`,
  lookBehind: String.raw`\(\?<[=!]`,
  lookAhead: String.raw`\(\?[=!]`,
  namedGroup: String.raw`\(\?<[^>]*>`,
  group: String.raw`\(\?:`,
  flags: String.raw`\(\?`,
  anything: String.raw`\[\^\]`,
  nothing: String.raw`\[\]`,
  negatedSet: String.raw`\[\^`,
  set: String.raw`\[`,
  setEnd: String.raw`\]`,
  count: String.raw`\{\d+(?:,\d*)?\}`,
  dot: String.raw`\.`,
  dash: '-',
  literal: '.',
} as const

/** The long names of the general categories and the short name RE2 knows each by. */
export const CATEGORY_NAMES: Readonly<Record<string, string>> = {
  Letter: 'L',
  Cased_Letter: 'LC',
  Uppercase_Letter: 'Lu',
  Lowercase_Letter: 'Ll',
  Titlecase_Letter: 'Lt',
  Modifier_Letter: 'Lm',
  Other_Letter: 'Lo',
  Mark: 'M',
  Combining_Mark: 'M',
  Nonspacing_Mark: 'Mn',
  Spacing_Mark: 'Mc',
  Enclosing_Mark: 'Me',
  Number: 'N',
  Decimal_Number: 'Nd',
  digit: 'Nd',
  Letter_Number: 'Nl',
  Other_Number: 'No',
  Punctuation: 'P',
  punct: 'P',
  Connector_Punctuation: 'Pc',
  Dash_Punctuation: 'Pd',
  Open_Punctuation: 'Ps',
  Close_Punctuation: 'Pe',
  Initial_Punctuation: 'Pi',
  Final_Punctuation: 'Pf',
  Other_Punctuation: 'Po',
  Symbol: 'S',
  Math_Symbol: 'Sm',
  Currency_Symbol: 'Sc',
  Modifier_Symbol: 'Sk',
  Other_Symbol: 'So',
  Separator: 'Z',
  Space_Separator: 'Zs',
  Line_Separator: 'Zl',
  Paragraph_Separator: 'Zp',
  Other: 'C',
  Control: 'Cc',
  cntrl: 'Cc',
  Format: 'Cf',
  Unassigned: 'Cn',
  Private_Use: 'Co',
  Surrogate: 'Cs',
}

const TOKEN = new RegExp(Object.values(PATTERN_FORMS).join('|'), 'suy')

const SPACE: readonly [number, number][] = [
  [0x9, 0xd],
  [0x20, 0x20],
  [0xa0, 0xa0],
  [0x1680, 0x1680],
  [0x2000, 0x200a],
  [0x2028, 0x2029],
  [0x202f, 0x202f],
  [0x205f, 0x205f],
  [0x3000, 0x3000],
  [0xfeff, 0xfeff],
]

const hex = (code: number): string => `\\x{${code.toString(16).toUpperCase()}}`
const ranges = (list: readonly [number, number][]): string =>
  list.map(([from, to]) => (from === to ? hex(from) : `${hex(from)}-${hex(to)}`)).join('')

const starts = [0, ...SPACE.map(([, to]) => to + 1)]
const ends = [...SPACE.map(([from]) => from - 1), 0x10ffff]
const SPACES = ranges(SPACE)
const NOT_SPACES = ranges(starts.map((from, i): [number, number] => [from, ends[i] ?? from]))
const ANY = `\\x{0}-${hex(0x10ffff)}`
const DOT = `[^${ranges([
  [0xa, 0xa],
  [0xd, 0xd],
  [0x2028, 0x2029],
])}]`

const SHORT = new Set(Object.values(CATEGORY_NAMES))

const count = (token: string): string => token.replace(/(?<!\d)0+(?=\d)/gu, '')

function property(token: string, inSet: boolean): string {
  const [name = '', value] = token.slice(3, -1).split('=')
  const escape = token.slice(0, 2)
  if (value === undefined) {
    const short = SHORT.has(name) ? name : CATEGORY_NAMES[name]
    if (short !== undefined) return `${escape}{${short}}`
    if (name === 'Any') return `${escape}{Any}`
    if (name === 'ASCII') {
      if (inSet) return escape === '\\p' ? `${hex(0)}-${hex(0x7f)}` : `${hex(0x80)}-${hex(0x10ffff)}`
      return `[${escape === '\\p' ? '' : '^'}${hex(0)}-${hex(0x7f)}]`
    }
  } else {
    if (name === 'gc' || name === 'General_Category') return `${escape}{${CATEGORY_NAMES[value] ?? value}}`
    if (name === 'sc' || name === 'Script') return `${escape}{${value}}`
  }
  throw new UntranslatablePattern(`it uses ${token}`)
}

function character(code: number): string {
  if (code >= 0xd800 && code <= 0xdfff) throw new UntranslatablePattern('it names half of a surrogate pair')
  return hex(code)
}

function codePoint({ 0: token, groups = {} }: RegExpExecArray): number | undefined {
  const { braced, high, low, unit, byte, control } = groups
  const digits = braced ?? unit ?? byte
  if (digits !== undefined) return Number.parseInt(digits, 16)
  if (high !== undefined && low !== undefined)
    return String.fromCharCode(Number.parseInt(high, 16), Number.parseInt(low, 16)).codePointAt(0)
  if (control !== undefined) return control.charCodeAt(0) % 32
  if (token === '\\0') return 0
  if (token.startsWith('\\'))
    return 'bBdDwWsSfnrtvpPk123456789'.includes(token.charAt(1)) ? undefined : token.codePointAt(1)
  return token.codePointAt(0)
}

function shared(token: string, inSet: boolean): string | undefined {
  if (/^\\[pP]\{/u.test(token)) return property(token, inSet)
  if (/^\\(k|[1-9])/u.test(token)) throw new UntranslatablePattern('it uses a back-reference')
  return /^\\[dDwWfnrtv]$/u.test(token) ? token : undefined
}

function outsideClass(match: RegExpExecArray): string {
  const [token] = match
  if (token === '\\s') return `[${SPACES}]`
  if (token === '\\S') return `[^${SPACES}]`
  if (token === '\\b' || token === '\\B') return token
  if (token === '.') return DOT
  if (token === '[]') return `[^${ANY}]`
  if (token === '[^]') return `[${ANY}]`
  if (token === '(?=' || token === '(?!') throw new UntranslatablePattern('it uses look-ahead')
  if (token === '(?<=' || token === '(?<!') throw new UntranslatablePattern('it uses look-behind')
  if (token.startsWith('(?<')) return '(?:'
  if (token === '(?') throw new UntranslatablePattern('it changes flags inside the pattern')
  const code = token.startsWith('\\') ? codePoint(match) : undefined
  if (/^\{\d/u.test(token)) return count(token)
  return shared(token, false) ?? (code === undefined ? token : character(code))
}

function inClass(match: RegExpExecArray): string {
  const [token] = match
  if (token === '\\s') return SPACES
  if (token === '\\S') return NOT_SPACES
  if (token === '\\b') return hex(8)
  const known = shared(token, true)
  if (known !== undefined) return known
  const code = codePoint(match)
  return code === undefined ? token : character(code)
}

function translate(pattern: string): string {
  const token = new RegExp(TOKEN)
  let out = ''
  let open = false
  let atom = false
  let ranging = false
  for (let match = token.exec(pattern); match !== null; match = token.exec(pattern)) {
    let [text] = match
    if (open && /^[[({]/u.test(text)) {
      text = text.charAt(0)
      token.lastIndex = match.index + 1
      match[0] = text
    }
    if (!open) {
      if (text === '[' || text === '[^') {
        open = true
        atom = false
        out += text
      } else {
        out += outsideClass(match)
      }
    } else if (text === ']') {
      open = false
      out += text
    } else if (text === '-' && atom && pattern.charAt(token.lastIndex) !== ']') {
      atom = false
      ranging = true
      out += text
    } else {
      atom = !ranging && !/^\\[dDwWsSpP]/u.test(text)
      ranging = false
      out += inClass(match)
    }
  }
  return out
}

/**
 * `pattern`, a valid JavaScript pattern with the `u` flag, in the RE2 syntax of a schema's `pattern`, matching the
 * same strings. Throws {@link UntranslatablePattern} where RE2 has no such pattern.
 */
export function re2Pattern(pattern: string): string {
  const translated = translate(pattern)
  try {
    compilePattern(translated)
  } catch (error) {
    if (!(error instanceof PatternError)) throw error
    throw new UntranslatablePattern(`RE2 reports ${error.message.replace(/^error parsing regexp: /u, '')}`)
  }
  return translated
}
