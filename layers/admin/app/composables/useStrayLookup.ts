import { inject } from 'vue'
import type { ValuePath } from '#kestrel-core/held-references'
import { BLOCK_SCOPE_PREFIX, editorFormContextKey, fieldPlaceKey, fieldScopeKey } from '../utils/editor-form-context'
import type { StrayValue } from '../utils/stray-values'

/** Finds the stored values without a field that belong to a place around the caller or below it. */
export function useStrayLookup() {
  const form = inject(editorFormContextKey, null)
  const scope = inject(fieldScopeKey, null)
  const around = scope?.startsWith(BLOCK_SCOPE_PREFIX) ? scope.slice(BLOCK_SCOPE_PREFIX.length) : null
  const outer = inject(fieldPlaceKey, () => [])
  return {
    /** The way to the field `name` beside the caller, from the block or the entry it stands in. */
    placeOf: (name: string): ValuePath => [...outer(), name],
    /** What the block, the row or the field at `at` holds itself; `block` is for a caller that stands around the fields of that block. */
    straysAt(at: ValuePath, block: string | null = around): StrayValue[] {
      const wanted = JSON.stringify(at)
      return (form?.strays?.value ?? []).filter((stray) => stray.block === block && JSON.stringify(stray.at) === wanted)
    },
    remove: (stray: StrayValue): void => form?.removeStray?.(stray),
  }
}
