import { controlCharactersIn, type FoundCharacter } from '@michaelthielemann/kestrel-contracts/helpers/text-characters'
import type { Translate } from '../actions/types'
import { characterName } from './corrections'
import type { FailureParts } from './display-text'
import { pluralRule } from './validation-text'

const WHITE_SPACE: ReadonlySet<string> = new Set(['U+0009', 'U+000A', 'U+000D'])
const LINE_BREAK = /\r\n|\r|\n/g

/** How a text is read for control characters: `multiline` places a character by its line, `counted` says where a character stands, which rich text cannot. */
export interface ControlReading {
  multiline: boolean
  counted: boolean
}

/** The control characters of `text` the hint names; a tab and a line break are white space and none of them. */
export function hintedCharacters(text: string): FoundCharacter[] {
  return controlCharactersIn(text).filter(({ character }) => !WHITE_SPACE.has(character))
}

/** `text` without the characters {@link hintedCharacters} names. */
export function withoutHinted(text: string): string {
  let kept = ''
  let from = 0
  for (const { position } of hintedCharacters(text)) {
    kept += text.slice(from, position)
    from = position + 1
  }
  return kept + text.slice(from)
}

function place(t: Translate, text: string, position: number, multiline: boolean): string {
  const before = text.slice(0, position)
  if (!multiline) return t('hint.control.position', { position: [...before].length + 1 })
  const lines = before.split(LINE_BREAK)
  return t('hint.control.line', { line: lines.length, column: [...(lines.at(-1) ?? '')].length + 1 })
}

/** `text` as a field of one line shows it: a space for each line break. */
export const onOneLine = (text: string): string => text.replace(LINE_BREAK, ' ')

/** The note at a field of one line whose `text` holds a line break, which an edit turns into a space; `null` without one. */
export const lineBreakText = (t: Translate, text: string | null | undefined): string | null =>
  text && onOneLine(text) !== text ? t('hint.lineBreak') : null

/**
 * The hint about the control characters of `text`: what the text holds, naming the first and where it stands, what that
 * does on the website and the fix; `null` without one.
 */
export function controlHintText(
  t: Translate,
  lang: string | undefined,
  text: string | null | undefined,
  { multiline, counted }: ControlReading,
): FailureParts | null {
  const found = text ? hintedCharacters(text) : []
  const [first] = found
  if (!text || !first) return null
  const name = characterName(t, first.character)
  const at = counted ? place(t, text, first.position, multiline) : ''
  const fix = t(`hint.controlFix_${pluralRule(lang, found.length)}`)
  if (found.length === 1) return { message: at ? t('hint.controlAt', { name, at }) : t('hint.control', { name }), fix }
  const named = at ? t('hint.control.named', { name, at }) : name
  return {
    message: t('hint.controls', {
      n: found.length,
      found: t('hint.control.more', { found: named, n: found.length - 1 }),
    }),
    fix,
  }
}
