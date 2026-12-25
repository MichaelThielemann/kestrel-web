import { computed, onScopeDispose, shallowRef, watch, type ComputedRef } from 'vue'
import type { EditorFormContext } from '../utils/editor-form-context'
import { placeName } from '../utils/gap-places'
import { MEDIA_TARGET, rowReferences } from '../utils/row-references'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useMediaCapabilities } from '#kestrel-admin/composables/useMediaCapabilities'
import { locateMedia } from '#kestrel-admin/composables/useMediaTrash'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

/** A field in a row that holds the id of a file or an entry the server does not have. */
export interface MissingPlace {
  key: string
  /** The place in the words of the admin. */
  where: string
  /** The JSON Pointer of the field in the document. */
  pointer: string
}

/**
 * The places in the repeater rows of `form` whose file or entry does not exist. A file in the trash exists. An id the
 * account may not look up, or whose lookup failed, is not listed, nor is a file where the account may not see the trash.
 */
export function useMissingReferences(form: Pick<EditorFormContext, 'fields' | 'values'>): ComputedRef<MissingPlace[]> {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { trash } = useMediaCapabilities()
  const { t, lang } = useT()
  const references = computed(() => rowReferences(form.fields.value, form.values))

  const entries = computed(() => references.value.filter(({ target }) => target !== MEDIA_TARGET).map(({ target, id }) => ({ type: target, id, fields: [] })))
  const { isGone } = useReferrerLabels(entries, () => true)

  const goneFiles = shallowRef<ReadonlySet<string>>(new Set())
  const asked = new Set<string>()
  let there = true
  async function lookUp(ids: readonly string[]) {
    for (const id of ids) asked.add(id)
    try {
      const found = await locateMedia(api, capabilities, ids)
      if (there) goneFiles.value = new Set([...goneFiles.value, ...ids.filter((id) => found.get(id) === null)])
    } catch {
      for (const id of ids) asked.delete(id)
    }
  }
  const files = computed(() => [...new Set(references.value.filter(({ target }) => target === MEDIA_TARGET).map(({ id }) => id))])
  watch(files, (ids) => {
    const wanted = ids.filter((id) => !asked.has(id))
    if (wanted.length > 0 && capabilities.has('listMedia') && (!trash.value || capabilities.has('listMediaTrash'))) void lookUp(wanted)
  }, { immediate: true })
  onScopeDispose(() => { there = false })

  return computed(() => {
    const gone = references.value.filter(({ target, id }) => (target === MEDIA_TARGET ? goneFiles.value.has(id) : isGone({ type: target, id, fields: [] })))
    return [...new Set(gone.map(({ pointer }) => pointer))].map((pointer) => ({ key: pointer, pointer, where: placeName(pointer, form.values, { fields: form.fields.value, blocks: [] }, lang.value, t) }))
  })
}
