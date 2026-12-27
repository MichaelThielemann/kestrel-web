import type { DisplayText } from './display-text'
import type { ApiErrorDetails, Document } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'

/** A working copy as the backend answers it: the fields the editor saved, when, and the page it began from. It names no author; `mine` says whether the caller saved into it. */
export interface WorkingCopyView {
  collection: string
  documentId: string
  locale: string
  snapshot: Record<string, unknown>
  updatedAt: number
  baseUpdatedAt: number
  baseRevisionId: string | null
  mine: boolean
}

export function isCopyView(value: unknown): value is WorkingCopyView {
  return (
    typeof value === 'object' &&
    value !== null &&
    'snapshot' in value &&
    typeof value.snapshot === 'object' &&
    value.snapshot !== null &&
    'updatedAt' in value &&
    typeof value.updatedAt === 'number' &&
    'baseUpdatedAt' in value &&
    typeof value.baseUpdatedAt === 'number'
  )
}

/** The stored entry as the editor shows it while a working copy exists: the copy's fields over the entry, without its status, which belongs to the workflow, and the copy's `updatedAt`, which a save of the copy is checked against. */
export function overlayCopy(row: Document, copy: WorkingCopyView, statusField: string): Document {
  const fields = Object.fromEntries(Object.entries(copy.snapshot).filter(([key]) => key !== statusField))
  return boundaryCast<Document>({ ...row, ...fields, updatedAt: copy.updatedAt }, 'json')
}

export type ApplyRefusal = 'sameActor' | 'copyChanged' | 'pageChanged' | 'copyGone'

export function applyRefusal(
  failure: { code?: string; details?: ApiErrorDetails } | null | undefined,
): ApplyRefusal | null {
  if (failure?.code === 'NOT_FOUND') return 'copyGone'
  if (failure?.code !== 'CONFLICT') return null
  if (failure.details?.reason === 'sameActor') return 'sameActor'
  if (failure.details?.reason !== 'stale') return null
  return failure.details.copy === undefined || failure.details.pageChanged === true ? 'pageChanged' : 'copyChanged'
}

/** What the editor tells its header and notices about the entry's working copy. */
export interface WorkingCopyState {
  /** A copy exists, whether or not the entry is live. */
  pending: boolean
  /** The caller saved into the copy. */
  mine: boolean
  /** The fields of a copy left beside an entry that is not live are in the form, unsaved. */
  loaded?: boolean
  /** The entry beside the copy already holds everything the copy does. */
  equal?: boolean
  /** When the copy was last saved; `null` without one. */
  savedAt?: number | null
  /** The locale being edited is live, so its saves go into the copy. */
  live: boolean
  canApply: boolean
  /** The caller has the right to publish a working copy of this collection. */
  mayApply?: boolean
  canDiscard: boolean
  /** Why the last discard failed; empty when none did. */
  discardError?: DisplayText
  /** Why applying is refused for now: the person saved into the copy, or lacks the right to publish. */
  blocked: 'sameActor' | 'noRight' | null
  applying: boolean
  discarding: boolean
}
