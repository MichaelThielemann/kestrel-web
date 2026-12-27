<script setup lang="ts">
import { findCollection } from '#kestrel-admin/utils/collections'
import type { PageFieldsBindings } from '../utils/editor-form-context'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<PageFieldsBindings>()
const emit = defineEmits<{ update: [name: string, value: unknown] }>()
const { t } = useT()

const { schema } = useSchema()
const def = computed(() => findCollection(schema.value, props.collection))
const seo = computed(() => def.value?.seo ?? false)
const seoFields = computed(() => def.value?.seoFields)
const layoutField = computed(() => def.value?.layoutField ?? false)
const locked = computed(() =>
  def.value?.transitions !== undefined && def.value.workflow ? [def.value.workflow.field] : [],
)
const shownFields = computed(() => {
  const [field] = locked.value
  const own = field === undefined ? undefined : props.fields[field]
  return field === undefined || own === undefined
    ? props.fields
    : { ...props.fields, [field]: { ...own, hint: t('workflow.statusLocked') } }
})
</script>

<template>
  <div class="page-fields-pane u-stack" data-history-panel="">
    <KestrelUiFieldset v-if="translatable" :label="t('localeBar.fieldLabel')">
      <KestrelLocaleBar
        :id="id"
        :collection="collection"
        :mode="mode"
        :current="locale"
        :stored="stored"
        :stale="stale"
        :disabled="disabled"
      />
    </KestrelUiFieldset>
    <KestrelPageFields
      :fields="shownFields"
      :locked="locked"
      :field-layout="fieldLayout"
      :seo-fields="seoFields"
      :values="values"
      :errors="errors"
      :gaps="gaps"
      :row-errors="rowErrors"
      :row-gaps="rowGaps"
      :locale="locale"
      :seo="seo"
      :seo-localized="seoLocalized"
      :layout-field="layoutField"
      :disabled="disabled"
      @update="(name, value) => emit('update', name, value)"
    />
  </div>
</template>
