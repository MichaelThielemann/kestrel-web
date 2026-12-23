<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiCombobox from '../ui/Combobox.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiValueChips from '../ui/ValueChips.vue'
import UiFieldset from '../ui/Fieldset.vue'
import { useRecordOptions } from '../../composables/useRecordOptions'
import { descendantsOf, usePageTree } from '../../composables/usePageTree'
import { PARENT_FIELD } from '../../composables/usePathPreview'
import { editorFormContextKey } from '../../utils/editor-form-context'
import type { FieldComponentProps, FieldOption } from '../../utils/field-component'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | string[] | null>()

const cfg = computed(() => {
  const field = props.field
  if (!fieldIs(field, 'relation')) return { collection: '', many: false, label: undefined as string | undefined }
  const r = field.relation
  return { collection: r.collection, many: !!r.many, label: r.labelField }
})
const required = computed(() => !!props.field.required)

const ids = computed<string[]>(() =>
  cfg.value.many ? (Array.isArray(model.value) ? model.value : []) : (typeof model.value === 'string' ? [model.value] : []))

const collection = computed(() => cfg.value.collection)
const locale = computed(() => props.locale)
const labelField = computed(() => cfg.value.label)

const form = inject(editorFormContextKey, null)
const editing = computed(() => form?.pageFieldsBindings.value)
const deps = useActionDeps()
const ownTree = editing.value !== undefined && editing.value.collection === cfg.value.collection && deps.capabilities.hasVerb(cfg.value.collection, 'tree')
  ? usePageTree(deps, cfg.value.collection)
  : undefined
if (ownTree !== undefined && editing.value?.id !== 'new') void ownTree.load()
const exclude = computed<ReadonlySet<string>>(() => {
  const id = editing.value?.id
  if (ownTree === undefined || id === undefined || id === 'new') return new Set()
  return new Set([id, ...descendantsOf(ownTree.nodes.value, id)])
})

const { options, selected, loading, error: loadFailed, errorText: loadError, onSearch, retry } = useRecordOptions(collection, ids, locale, labelField, exclude)
const { t } = useT()
const viewOnly = useViewOnly()
const gone = computed(() => !cfg.value.many && props.fieldKey === PARENT_FIELD && form?.errorReasons[PARENT_FIELD] === 'parentMissing')
const shownSelected = computed<FieldOption[]>(() => (gone.value ? selected.value.map((o) => ({ value: o.value, label: t('combobox.not_found'), placeholder: true })) : selected.value))
const shownOptions = computed(() => (gone.value ? options.value.filter((o) => !selected.value.some((s) => s.value === o.value)) : options.value))
const selectedLabels = computed(() => shownSelected.value.map((option) => option.label))
</script>

<template>
  <UiField v-if="viewOnly && !cfg.many" :id="id" :label="name" :hint="hint" :error="error">
    <template #default="f">
      <UiTextInput :model-value="selectedLabels[0] ?? ''" readonly v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else-if="viewOnly" :id="id" :label="name" :hint="hint" :error="error">
    <UiValueChips :labels="selectedLabels" />
  </UiFieldset>
  <UiField v-else :id="id" :label="name" :hint="hint" :error="error" :warning="gap" :required="required">
    <template #default="f">
      <UiCombobox
        v-model="model"
        :options="shownOptions"
        :selected="shownSelected"
        :multiple="cfg.many"
        :loading="loading"
        :load-failed="loadFailed"
        :load-error="loadError"
        :disabled="disabled"
        :placeholder="t('field.relation.placeholder')"
        :input-id="f.id"
        :invalid="f['aria-invalid'] === 'true'"
        :warning="!!f.class"
        :describedby="f['aria-describedby']"
        :required="f.required"
        @search="onSearch"
        @retry="retry"
      />
    </template>
  </UiField>
</template>
