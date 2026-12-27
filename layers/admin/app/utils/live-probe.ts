import type { AdminSchema } from '../types/api'

/** How to read whether an entry is public: its state field, the live state, and each language that has a state of its own. */
export interface LiveProbe {
  field: string
  state: string
  locales: readonly (string | undefined)[]
}

/** The probe of `collection`, `undefined` without a publishing step. */
export function liveProbe(schema: AdminSchema | null | undefined, collection: string): LiveProbe | undefined {
  const def = schema?.collections.find((candidate) => candidate.name === collection)
  const workflow = def?.workflow
  if (def === undefined || workflow === undefined) return undefined
  const localized = def.fields[workflow.field]?.localized === true
  return {
    field: workflow.field,
    state: workflow.live,
    locales: localized ? (schema?.locales.all ?? [undefined]) : [undefined],
  }
}
