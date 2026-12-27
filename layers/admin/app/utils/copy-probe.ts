import type { AdminSchema } from '../types/api'

/** The languages an entry can have a working copy in, and what the view already shows of it in its own language. */
export interface CopyProbe {
  locales: readonly (string | undefined)[]
  listed: (id: string) => boolean | undefined
}

/** The probe of `collection`: every language of the content, or the one read of a collection without languages. */
export function copyProbe(
  schema: AdminSchema | null | undefined,
  collection: string,
  listed: CopyProbe['listed'],
): CopyProbe {
  const translatable = schema?.collections.find((candidate) => candidate.name === collection)?.translatable === true
  return { locales: translatable ? schema.locales.all : [undefined], listed }
}
