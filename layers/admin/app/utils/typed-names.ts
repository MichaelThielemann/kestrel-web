import { correctFolder, type CorrectedValue } from '@michaelthielemann/kestrel-contracts/helpers/identifiers'
import {
  removedCharacters,
  unstorableCharactersIn,
  withoutUnstorableCharacters,
} from '@michaelthielemann/kestrel-contracts/helpers/text-characters'
import { correctFileName, judgeFileName } from '@michaelthielemann/kestrel-media-default/names'
import type { CorrectedInput } from '../composables/useCorrectedInput'

/**
 * `typed` in the form a rename stores it. The name `held`, which the file has, stays, and so does an empty one and one
 * that is too long, for the field to refuse.
 */
export function correctTypedFileName(typed: string, held: string): CorrectedValue {
  if (typed === held) return { value: typed, changes: [] }
  const name = typed.trim()
  const edges = name === typed ? [] : ['edge-white-space' as const]
  if (name === '' || name === held || judgeFileName(name, held).tooLong) return { value: name, changes: edges }
  const { changes, ...stored } = correctFileName(name)
  return { ...stored, changes: [...edges, ...changes] }
}

/** The name of a file in a field that opens with the name it has. */
export const typedFileName = (held: () => string): CorrectedInput => ({
  kind: 'fileName',
  stored: held,
  correct: (value) => correctTypedFileName(value, held()),
})

/** The name of a folder. */
export const typedFolder: CorrectedInput = { kind: 'folder', correct: correctFolder }

/** A text that is stored as it was typed, but for the characters no database holds. */
export const typedText: CorrectedInput = {
  correct: (text) => {
    const found = unstorableCharactersIn(text)
    return found.length === 0
      ? { value: text, changes: [] }
      : { value: withoutUnstorableCharacters(text), changes: ['control-characters'], removed: removedCharacters(found) }
  },
}
