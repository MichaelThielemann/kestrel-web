import { textLength } from '@michaelthielemann/kestrel-contracts/helpers/field-bounds'
import { isLongerThan, LENGTH_LIMITS } from '@michaelthielemann/kestrel-contracts/helpers/length-limits'
import { correctFileName, safeName } from '@michaelthielemann/kestrel-media-default/names'
import type { Translate } from '../actions/types'

/** What has a length limit of the server; `folderInPlace` is the path of a folder whose place is given, `subfolder` that of a folder or of one inside it. */
export type LengthKind =
  'username' | 'role' | 'folder' | 'folderInPlace' | 'subfolder' | 'fileName' | 'tool' | 'model' | 'code'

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
  return field
    .split(/[./]/)
    .filter((part) => !/^\d*$/.test(part))
    .map((part) => FIELDS[part])
    .findLast((kind) => kind !== undefined)
}

/** Whether `value`, in the form it is stored in, has more characters than the server takes. It keeps what is stored already, `held`, however long that is. */
export const isTooLong = (kind: LengthKind, value: string, held?: string): boolean =>
  value !== held && isLongerThan(value, LIMITS[kind])

const bytesOf = (text: string): number => new TextEncoder().encode(text).length

const STORED_FILE_NAME = bytesOf(safeName('n'.repeat(LIMITS.fileName)))

function storedBytes(name: string): number {
  const { value, changes } = correctFileName(name)
  return bytesOf(changes.includes('shortened') ? name.normalize('NFC') : value)
}

/**
 * How much of what it may have `value` uses, for the counter of its field: characters, but bytes for the name of a file
 * that a rename takes, where a letter outside a–z counts as two or more. Over that limit the server cuts the name.
 */
export function lengthCounter(kind: LengthKind, value: string): string {
  if (kind !== 'fileName' || isLongerThan(value, LIMITS.fileName)) return `${textLength(value)} / ${LIMITS[kind]}`
  return `${value === '' ? 0 : storedBytes(value)} / ${STORED_FILE_NAME}`
}

/** Why a value is refused for its length, and what to do about it; `limit` is the one the server names, and without a `kind` the text names none. */
export function tooLongText(t: Translate, kind: LengthKind): { message: string; fix: string }
export function tooLongText(t: Translate, kind: LengthKind | undefined, limit: number): { message: string; fix: string }
export function tooLongText(
  t: Translate,
  kind: LengthKind | undefined,
  limit?: number,
): { message: string; fix: string } {
  const named = kind ?? 'other'
  return { message: t(`tooLong.${named}`, { max: limit ?? (kind && LIMITS[kind]) }), fix: t(`tooLong.${named}.fix`) }
}
