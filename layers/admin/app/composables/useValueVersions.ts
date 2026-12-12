import { readonly, shallowRef } from 'vue'

/** The version of each form value at one moment, by field key. */
export type ValueVersions = Readonly<Record<string, number>>

/**
 * Numbers every write to a form value, so that a change is seen without reading the value itself. A version names
 * one content of its key: a write takes a number never used before, and only a restore brings an old pair back.
 */
export function useValueVersions() {
  let last = 0
  let current: Record<string, number> = {}
  const revision = shallowRef(0)

  function bump(key: string): void {
    current[key] = ++last
    revision.value++
  }

  function of(key: string): number | undefined {
    return current[key]
  }

  function snapshot(): ValueVersions {
    return { ...current }
  }

  function restore(versions: ValueVersions): void {
    current = { ...versions }
    revision.value++
  }

  return { revision: readonly(revision), bump, of, snapshot, restore }
}

export type ValueVersionsHandle = ReturnType<typeof useValueVersions>
