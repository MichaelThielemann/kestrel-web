import type { ComputedRef, Ref } from 'vue'
import { findCollection, startPageOf } from '#kestrel-admin/utils/collections'
import type { EditorExpose } from '../utils/editor-expose'
import type { RestoreBaseline } from '../utils/revision-restore'
import { emptiedValues } from '../utils/stored-values'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useSchema } from '#kestrel-admin/composables/useSchema'

/** What the history dialog compares a version with to tell what restoring it changes: the saved record and its collection's settings. */
export function useRestoreBaseline(collection: string, editor: Ref<EditorExpose | null>): ComputedRef<RestoreBaseline> {
  const { schema } = useSchema()
  const { locales } = useContentLocales()
  const features = useFeatures()

  return computed(() => {
    const def = findCollection(schema.value, collection)
    const workflow = def?.workflow
    const sharedAcrossLocales = def?.translatable === true && locales.value.length > 1
    return {
      savedValues: editor.value?.savedValues ?? {},
      fieldKeys: editor.value?.fieldKeys ?? [],
      emptyValues: emptiedValues(def?.fields ?? {}, workflow?.field),
      blocksField: editor.value?.blocksField ?? '',
      workflow: workflow ? { field: workflow.field, live: workflow.live } : undefined,
      startPage: startPageOf(schema.value, def?.name ?? ''),
      sharedFields: sharedAcrossLocales
        ? Object.entries(def.fields)
            .filter(([, field]) => field.localized !== true)
            .map(([name]) => name)
        : [],
      redirects: features.has('redirects'),
      delivery: features.has('delivery'),
    }
  })
}
