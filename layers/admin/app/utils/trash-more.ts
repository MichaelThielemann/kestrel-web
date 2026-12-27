import type { TrashMissing, TrashRestoreOutcome } from '../actions/collectionTrash'

/** What still lies in the trash after a restore and belongs to what came back: other languages of the entries and files they use. `gone` are the references to something the answer does not name as a file in the trash, each with the row `of` that holds it. */
export interface TrashLeft {
  translations: { id: string; locale: string; expiresAt: number; of: string }[]
  files: string[]
  gone: (TrashMissing & { of: string })[]
}

/** Reads what the restores in `outcomes` left, with the other languages in `beside` that the trash holds of their documents; `null` where nothing is missing. A row the run itself wrote or reports as not written is not named again. */
export function leftInTrash(
  outcomes: readonly TrashRestoreOutcome[],
  beside: TrashLeft['translations'] = [],
): TrashLeft | null {
  const done = new Set(outcomes.flatMap((outcome) => [outcome.id, ...outcome.kept.map(({ id }) => id)]))
  const translations = new Map<string, TrashLeft['translations'][number]>()
  const files = new Set<string>()
  const lost = new Map<string, TrashLeft['gone'][number]>()
  for (const entry of beside) if (!done.has(entry.id)) translations.set(entry.id, entry)
  for (const outcome of outcomes) {
    for (const entry of outcome.languagesLeft ?? [])
      if (!done.has(entry.id)) translations.set(entry.id, { ...entry, of: outcome.id })
    for (const ref of outcome.missing ?? []) {
      if (ref.inTrash === true) files.add(ref.id)
      else lost.set(`${outcome.id} ${ref.field} ${ref.to} ${ref.id}`, { ...ref, of: outcome.id })
    }
  }
  if (translations.size + files.size + lost.size === 0) return null
  return { translations: [...translations.values()], files: [...files], gone: [...lost.values()] }
}
