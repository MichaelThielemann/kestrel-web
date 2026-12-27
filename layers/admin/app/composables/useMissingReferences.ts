import { computed, onScopeDispose, shallowRef, watch, type ComputedRef } from 'vue'
import type { EditorFormContext } from '../utils/editor-form-context'
import {
  byField,
  documentReferences,
  referencePlace,
  type DocumentForm,
  type DocumentReference,
  type ReferencePlace,
} from '../utils/document-references'
import { inFormOrder } from '../utils/gap-places'
import { MEDIA_TARGET, refusedWhenMissing } from '#kestrel-core/held-references'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useMediaCapabilities } from '#kestrel-admin/composables/useMediaCapabilities'
import { locateMedia } from '#kestrel-admin/composables/useMediaTrash'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

/** A field that holds the id of a file or an entry the server does not have. */
export interface MissingPlace extends ReferencePlace {
  key: string
  /** What is missing. */
  kind: 'file' | 'entry'
  /** Whether the server refuses the next write because of it: it does where the id is not the one the written entry holds already, and never for a working copy. */
  blocking: boolean
  /** The ids at the place that lead to nothing. */
  references: readonly DocumentReference[]
}

type MissingForm = Pick<
  EditorFormContext,
  'fields' | 'values' | 'blocksField' | 'writtenKeys' | 'placeSchema' | 'keepsMissing'
>

/**
 * The places of the document in `form` whose file or entry does not exist, in the order of the form: in its fields, in
 * repeater rows and in blocks, also where a condition hides the field. A file in the trash exists. An id the account may not look up, or
 * whose lookup failed, is not listed, nor is a file the account may not look for in the trash or that may lie in a part
 * of the trash that is not read.
 */
export function useMissingReferences(form: MissingForm): ComputedRef<MissingPlace[]> {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { seesEveryFile } = useMediaCapabilities()
  const { t, lang } = useT()
  const { blocks } = useBlocks()
  const documentForm = (): DocumentForm => ({
    fields: form.fields.value,
    values: form.values,
    blocksField: form.blocksField.value,
    blocks: form.blocksField.value ? blocks.value : [],
  })
  const references = computed(() => documentReferences(documentForm()))

  const entries = computed(() =>
    references.value
      .filter(({ target }) => target !== MEDIA_TARGET)
      .map(({ target, id }) => ({ type: target, id, fields: [] })),
  )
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
  const files = computed(() => [
    ...new Set(references.value.filter(({ target }) => target === MEDIA_TARGET).map(({ id }) => id)),
  ])
  watch(
    files,
    (ids) => {
      const wanted = ids.filter((id) => !asked.has(id))
      if (wanted.length > 0 && seesEveryFile.value) void lookUp(wanted)
    },
    { immediate: true },
  )
  onScopeDispose(() => {
    there = false
  })

  return computed(() => {
    const written = form.writtenKeys?.value ?? []
    const document = documentForm()
    const missing = references.value.filter(({ target, id }) =>
      target === MEDIA_TARGET ? goneFiles.value.has(id) : isGone({ type: target, id, fields: [] }),
    )
    const schema = form.placeSchema?.() ?? { fields: document.fields, blocks: document.blocks }
    return inFormOrder(byField(missing), ([{ pointer }]) => pointer, document.values, schema, lang.value, t).map(
      ([reference, ...others]) => ({
        ...referencePlace(reference, document, lang.value, t),
        key: reference.pointer,
        kind: reference.target === MEDIA_TARGET ? 'file' : 'entry',
        blocking:
          refusedWhenMissing(reference) &&
          written.includes(reference.carrier) &&
          form.keepsMissing?.(reference.carrier, reference.id) !== true,
        references: [reference, ...others],
      }),
    )
  })
}
