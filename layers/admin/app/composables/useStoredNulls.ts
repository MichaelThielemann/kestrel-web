import { shallowRef } from 'vue'
import type { ValueVersionsHandle } from './useValueVersions'

/**
 * Knows which values of the form stand for a stored `null`. The form shows such a field as an empty text, list or
 * period, and in a language other than the default one `null` is another content than an empty text. `read` names the
 * record an unchanged field stands for, `mark` a value loaded as `null`, which counts until the field is written again.
 */
export function useStoredNulls(versions: ValueVersionsHandle) {
  const names = shallowRef<ReadonlySet<string>>(new Set())
  const marks = new Set<number>()

  function read(source: Record<string, unknown> | null): void {
    names.value = new Set(Object.entries(source ?? {}).filter(([, value]) => value === null).map(([name]) => name))
  }

  function mark(name: string): void {
    const version = versions.of(name)
    if (version !== undefined) marks.add(version)
  }

  const marked = (name: string): boolean => marks.has(versions.of(name) ?? -1)

  return { read, mark, marked, unchanged: (name: string): boolean => names.value.has(name) }
}
