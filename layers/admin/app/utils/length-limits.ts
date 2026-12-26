import { textLength } from '@michaelthielemann/kestrel-contracts/helpers/field-bounds'
import { isLongerThan, LENGTH_LIMITS } from '@michaelthielemann/kestrel-contracts/helpers/length-limits'
import { safeName } from '@michaelthielemann/kestrel-media-default/names'
import type { Translate } from '../actions/types'

/** What has a length limit of the server; `folderInPlace` is the path of a folder whose place is given, `subfolder` that of a folder or of one inside it. */
export type LengthKind = 'username' | 'role' | 'folder' | 'folderInPlace' | 'subfolder' | 'fileName' | 'tool' | 'model' | 'code'

const LIMITS: Readonly<Record<LengthKind, number>> = {
  username: LENGTH_LIMITS.accountName,
  role: LENGTH_LIMITS.roleName,
  folder: LENGTH_LIMITS.mediaFolder,
  folderInPlace: LENGTH_LIMITS.mediaFolder,
  subfolder: LENGTH_LIMITS.mediaFolder,
  fileName: LENGTH_LIMITS.fileName,
  tool: LENGTH_LIMITS.aiTool,
  model: LENGTH_LIMITS.aiTool,
  code: LENGTH_LIMITS.oneTimeCode,
}

const FIELDS: Readonly<Record<string, LengthKind>> = {
  username: 'username',
  roles: 'role',
  folder: 'folder',
  path: 'subfolder',
  filename: 'fileName',
  tool: 'tool',
  model: 'model',
  code: 'code',
}

/** What the server names with `field`, such as `roles.0` or `provenance.tool`; undefined for a field that has no limit here. */
export function lengthKindOf(field: string): LengthKind | undefined {
  return field.split(/[./]/).filter((part) => !/^\d*$/.test(part)).map((part) => FIELDS[part]).findLast((kind) => kind !== undefined)
}

/** Whether `value`, in the form it is stored in, has more characters than the server takes. It keeps what is stored already, `held`, however long that is. */
export const isTooLong = (kind: LengthKind, value: string, held?: string): boolean => value !== held && isLongerThan(value, LIMITS[kind])

/** The most characters of the name a file is stored under. A longer one that a rename takes is cut to it. */
export const STORED_FILE_NAME = safeName('n'.repeat(LIMITS.fileName)).length

/** How many of the characters it may have `value` uses, for the counter of its field. For the name of a file that is what is stored of it, as long as a rename takes the name. */
export const lengthCounter = (kind: LengthKind, value: string): string => `${textLength(value)} / ${kind === 'fileName' && !isLongerThan(value, LIMITS.fileName) ? STORED_FILE_NAME : LIMITS[kind]}`

/** Why a value is refused for its length, and what to do about it; `limit` is the one the server names, and without a `kind` the text names none. */
export function tooLongText(t: Translate, kind: LengthKind): { message: string, fix: string }
export function tooLongText(t: Translate, kind: LengthKind | undefined, limit: number): { message: string, fix: string }
export function tooLongText(t: Translate, kind: LengthKind | undefined, limit?: number): { message: string, fix: string } {
  const named = kind ?? 'other'
  return { message: t(`tooLong.${named}`, { max: limit ?? (kind && LIMITS[kind]) }), fix: t(`tooLong.${named}.fix`) }
}
