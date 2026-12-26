import { computed } from 'vue'
import type { Ref } from 'vue'
import type { Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { TranslationSourceView } from '../utils/editor-form-context'
import { translationSourceValues } from '../utils/translation-copy'
import type { StartPage } from '../utils/edit-form'

export interface UseTranslationSourceOptions {
  source: Ref<Document | null>
  primaryLocale: Ref<string>
  fields: Ref<Record<string, SerializedField>>
  startPage: () => StartPage | undefined
  setField: (name: string, value: unknown) => void
}

/** The primary-language document an open translation is written against, and the write of one of its fields into the form. */
export function useTranslationSource(opts: UseTranslationSourceOptions) {
  const translationSource = computed<TranslationSourceView | null>(() =>
    opts.source.value ? { locale: opts.primaryLocale.value, doc: { ...opts.source.value } } : null,
  )

  function copyFromSource(name: string): void {
    const field = opts.fields.value[name]
    const doc = opts.source.value
    if (!field || !doc) return
    const copied = translationSourceValues({ [name]: field }, { ...doc }, opts.startPage())
    if (Object.prototype.hasOwnProperty.call(copied, name)) opts.setField(name, structuredClone(copied[name]))
  }

  return { translationSource, copyFromSource }
}
