import { computed, inject, type ComputedRef } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { editorFormContextKey } from '../utils/editor-form-context'
import { fieldLabel } from '../utils/field-label'

/** What has to change in the form before a save sends one of the fields `names`, as part of a sentence; undefined when the next save does. */
export function useAwaitedChange(names: () => readonly string[]): ComputedRef<string | undefined> {
  const { t, lang } = useT()
  const form = inject(editorFormContextKey, null)
  return computed(() => {
    const written = form?.writtenKeys?.value
    if (!form || !written || names().some((name) => written.includes(name))) return undefined
    const labels = [...new Set(names())].map((name) =>
      name === form.blocksField.value
        ? t('removal.after.blocks')
        : t('removal.after.field', { field: fieldLabel(t, lang.value, name, form.fields.value[name]) }),
    )
    return new Intl.ListFormat(lang.value, { type: 'disjunction' }).format(labels)
  })
}
