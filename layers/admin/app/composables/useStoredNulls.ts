import { shallowReactive, shallowRef } from 'vue'
import type { ValueVersionsHandle } from './useValueVersions'

/**
 * Knows which values of the form stand for a stored `null`. The form shows such a field as an empty text, list or
 * period, and in a language other than the default one `null` is another content than an empty text. `read` names the
 * record an unchanged field stands for, `mark` says it of a value put into the form, until the field is written again.
 * `unchanged` tells whether a field still has the content it was read with.
 */
export function useStoredNulls(versions: ValueVersionsHandle, unchanged: (name: string) => boolean) {
  const names = shallowRef<ReadonlySet<string>>(new Set())
  const marks = shallowReactive(new Map<number, boolean>())

  function read(source: Record<string, unknown> | null): void {
    names.value = new Set(
      Object.entries(source ?? {})
        .filter(([, value]) => value === null)
        .map(([name]) => name),
    )
  }

  function mark(name: string, isNull: boolean): void {
    const version = versions.of(name)
    if (version !== undefined) marks.set(version, isNull)
  }

  const marked = (name: string): boolean | undefined => marks.get(versions.of(name) ?? -1)
  const stored = (name: string): boolean => names.value.has(name)

  return {
    read,
    mark,
    stored,
    holds: (name: string): boolean => marked(name) ?? (stored(name) && unchanged(name)),
    differs: (name: string): boolean => (marked(name) ?? stored(name)) !== stored(name),
  }
}

export type StoredNulls = ReturnType<typeof useStoredNulls>
