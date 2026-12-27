import type { TrashMissing, TrashRestoreOutcome } from '../actions/collectionTrash'

/** What still lies in the trash after a restore and belongs to what came back: other languages of the entries and files they use. `gone` are the references to something that a restore from here cannot bring back, `fields` the fields they are in. */
export interface TrashLeft {
  translations: { id: string, locale: string, expiresAt: number, of: string }[]
  files: string[]
  gone: number
  fields: string[]
}

/** Reads what the restores in `outcomes` left; `null` where nothing is missing. A translation the run already reports as kept is not named twice. */
export function leftInTrash(outcomes: readonly TrashRestoreOutcome[]): TrashLeft | null {
  const done = new Set(outcomes.flatMap((outcome) => [...(outcome.restored ? [outcome.id] : []), ...outcome.kept.map(({ id }) => id)]))
  const translations = new Map<string, TrashLeft['translations'][number]>()
  const files = new Set<string>()
  const lost = new Map<string, TrashMissing>()
  for (const outcome of outcomes) {
    for (const entry of outcome.languagesLeft ?? []) if (!done.has(entry.id)) translations.set(entry.id, { ...entry, of: outcome.id })
    for (const ref of outcome.missing ?? []) {
      if (ref.inTrash === true) files.add(ref.id)
      else lost.set(`${outcome.id} ${ref.field} ${ref.to} ${ref.id}`, ref)
    }
  }
  if (translations.size + files.size + lost.size === 0) return null
  return { translations: [...translations.values()], files: [...files], gone: lost.size, fields: [...new Set([...lost.values()].map(({ field }) => field))] }
}
