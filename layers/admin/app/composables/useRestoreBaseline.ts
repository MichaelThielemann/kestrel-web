import type { ComputedRef, Ref } from 'vue'
import { findCollection, homeSlugOf } from '#kestrel-admin/utils/collections'
import { initialValues } from '../utils/edit-form'
import type { EditorExpose } from '../utils/editor-expose'
import type { RestoreBaseline } from '../utils/revision-restore'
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
      emptyValues: initialValues(def?.fields ?? {}),
      blocksField: editor.value?.blocksField ?? '',
      workflow: workflow ? { field: workflow.field, live: workflow.live } : undefined,
      homeSlug: homeSlugOf(schema.value),
      sharedFields: sharedAcrossLocales ? Object.entries(def.fields).filter(([, field]) => field.localized !== true).map(([name]) => name) : [],
      redirects: features.has('redirects'),
      delivery: features.has('delivery'),
    }
  })
}
