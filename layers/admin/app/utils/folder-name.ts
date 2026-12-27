import type { Translate } from '../actions/types'
import { isValidFolderName } from './library'

const NAMED = 5

function characterText(t: Translate, character: string): string {
  if (/\s/u.test(character)) return t('media.folderName.space')
  if (/[\p{L}\p{N}\p{P}\p{S}]/u.test(character)) return t('media.folderName.character', { character })
  return `U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`
}

/** Why `name` cannot be the name of a folder, with the characters in it that are not allowed; `null` for one that can. */
export function folderNameRefusal(t: Translate, name: string): { message: string; fix: string } | null {
  if (name === '' || isValidFolderName(name)) return null
  const refused = [
    ...new Set(
      Array.from(name.normalize('NFC'))
        .filter((character) => !isValidFolderName(`n${character}`))
        .map((character) => characterText(t, character)),
    ),
  ]
  if (refused.length === 0)
    return { message: t('media.folderName.dots', { name }), fix: t('media.folderName.dots.fix') }
  const named = refused.slice(0, NAMED).join(', ')
  const characters = refused.length > NAMED ? t('gaps.more', { places: named, n: refused.length - NAMED }) : named
  return { message: t('media.folderName.refused', { characters }), fix: t('media.folderName.refused.fix') }
}
