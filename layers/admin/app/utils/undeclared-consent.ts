import { apiErrorDetails } from '#kestrel-core/app/utils/api-error'
import type { StrayValue } from './stray-values'

/**
 * One of the parts a write deletes, by its JSON Pointer in the stored content. `type`: the whole block, called by its
 * type; `value`: a field, all of it, too large for the server to tell the parts without a field in it apart.
 */
export interface DeletedPlace {
  path: string
  kind?: 'type' | 'member' | 'value'
  name?: string
}

/** What a write deletes of the stored content because the site has no field for it any more. */
export interface DeletedParts {
  total: number
  /** The hidden blocks that visitors see after the write. */
  unhidden: number
  /** The first of the parts. */
  places?: readonly DeletedPlace[]
}

/** What the question named to which the person editing said yes in the save on its way. */
export interface AgreedParts {
  /** The parts the save deletes from storage. */
  stored: readonly StrayValue[]
  /** The parts the form alone holds, which the save leaves out. */
  unsaved: readonly StrayValue[]
  /** The hidden blocks that visitors see after it. */
  unhidden: number
}

/** The part of a query that agrees to delete that many parts. */
export interface Consent {
  dropUndeclared?: number
}

function deletedPartsOf(error: unknown): DeletedParts | null {
  const details = apiErrorDetails(error)
  return details?.reason === 'undeclared' && typeof details.total === 'number'
    ? { total: details.total, unhidden: details.unhidden ?? 0, ...(details.places ? { places: details.places } : {}) }
    : null
}

/**
 * Sends a write, with the number of parts a question named that was answered with yes, if there was one. Where the server
 * counts another number, `agree` asks with that one before the write is sent again, told `again` when a number was sent
 * before; null when the answer is no. Without `agree`, and when the server refuses the number it named itself, the refusal is thrown.
 */
export async function withConsent<T>(
  send: (consent: Consent) => Promise<T>,
  agree: ((parts: DeletedParts, again: boolean) => Promise<boolean>) | undefined,
  agreed?: number,
): Promise<{ answer: T } | null> {
  for (let total = agreed; ;) {
    try {
      return { answer: await send(total === undefined ? {} : { dropUndeclared: total }) }
    } catch (e) {
      const parts = deletedPartsOf(e)
      if (parts === null || agree === undefined || parts.total === total) throw e
      if (!(await agree(parts, total !== undefined))) return null
      total = parts.total
    }
  }
}
