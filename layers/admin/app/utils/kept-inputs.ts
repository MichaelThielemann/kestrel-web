import type { EditorFormContext } from './editor-form-context'

/** Input a field holds that the model cannot carry, taken off the screen with its field. */
export interface KeptInput {
  /** The key the field reported `markInvalid` under. */
  key: string
  label: string
  message?: string
  /** The path of the field, for input the notice of a refused save leads to. */
  place?: string
  /** What the field needs to show the input again. */
  draft: unknown
  /** The input as text a person can read and copy. */
  text: string
  /** The field's value at the time, serialized; the input belongs to that value only. */
  stamp: string
}

/** What a field on screen holds; `reset` shows its model value again. */
export interface NotedInput {
  label: string
  text: () => string
  reset?: () => void
}

/** The held input of one form, on screen or not. */
export interface KeptInputs {
  /** Notes what a field on screen holds, `null` once it holds nothing. */
  note: (token: symbol, held: NotedInput | null) => void
  /** Keeps the input of the field at `path`; it counts as held until the field takes it back or is gone. */
  keep: (path: string, input: KeptInput) => void
  /**
   * Hands the draft of the field at `path` back, once, and only while its value is still the same. The input counts
   * as held until `restore` has returned, so the field can report it first.
   */
  take: (path: string, stamp: string, restore?: (draft: unknown) => void) => unknown
  /** Drops the input of fields that are no longer part of the entry. */
  prune: () => void
  /** Drops every held input, on screen or not, for changes the person discards. */
  clear: () => void
  /** Every held input, for a report of what would be lost. */
  texts: () => { label: string, text: string }[]
}

/** `shown` answers whether the entry still has the field at `path`, reported under `key`, and shows it. */
export function keptInputs(opts: { markInvalid: EditorFormContext['markInvalid'], shown: (key: string, path: string) => boolean }): KeptInputs {
  const kept = new Map<string, KeptInput & { token: symbol }>()
  const noted = new Map<symbol, NotedInput>()

  function drop(path: string): void {
    const entry = kept.get(path)
    if (!entry) return
    kept.delete(path)
    noted.delete(entry.token)
    opts.markInvalid(entry.key, entry.token, false)
  }

  return {
    note(token, held) {
      if (held) noted.set(token, held)
      else noted.delete(token)
    },
    keep(path, input) {
      drop(path)
      const token = Symbol('kept-input')
      kept.set(path, { ...input, token })
      noted.set(token, { label: input.label, text: () => input.text })
      if (input.place === undefined) opts.markInvalid(input.key, token, true, input.label, input.message)
      else opts.markInvalid(input.key, token, true, input.label, input.message, input.place)
    },
    take(path, stamp, restore) {
      const entry = kept.get(path)
      const draft = entry?.stamp === stamp ? entry.draft : undefined
      if (draft !== undefined) restore?.(draft)
      drop(path)
      return draft
    },
    prune() {
      for (const [path, entry] of kept) if (!opts.shown(entry.key, path)) drop(path)
    },
    clear() {
      for (const path of [...kept.keys()]) drop(path)
      for (const held of [...noted.values()]) held.reset?.()
    },
    texts: () => [...noted.values()].map((held) => ({ label: held.label, text: held.text() })),
  }
}
