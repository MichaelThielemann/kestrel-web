<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import UiField from '../ui/Field.vue'
import UiCombobox from '../ui/Combobox.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiValueChips from '../ui/ValueChips.vue'
import UiFieldset from '../ui/Fieldset.vue'
import { useRecordOptions } from '../../composables/useRecordOptions'
import { descendantsOf, usePageTree } from '../../composables/usePageTree'
import { PARENT_FIELD, pathPreviewKey } from '../../composables/usePathPreview'
import { editorFormContextKey } from '../../utils/editor-form-context'
import type { FieldComponentProps } from '../../utils/field-component'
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

const { options, selected, loading, error: loadFailed, onSearch } = useRecordOptions(collection, ids, locale, labelField, exclude)
const { t } = useT()
const viewOnly = useViewOnly()
const selectedLabels = computed(() => selected.value.map((option) => option.label))

const paths = props.fieldKey === PARENT_FIELD && !cfg.value.many && editing.value?.collection === cfg.value.collection ? inject(pathPreviewKey, null) : null
const stopParentLabel = paths === null
  ? undefined
  : watch(selected, (options) => {
      const first = options[0]
      paths.parentLabel.value = first === undefined || first.placeholder === true ? undefined : first.label
    }, { immediate: true })
onUnmounted(() => {
  stopParentLabel?.()
  if (paths !== null) paths.parentLabel.value = undefined
})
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
  <UiField v-else :id="id" :label="name" :hint="hint" :error="error" :required="required">
    <template #default="f">
      <UiCombobox
        v-model="model"
        :options="options"
        :selected="selected"
        :multiple="cfg.many"
        :loading="loading"
        :load-failed="loadFailed"
        :disabled="disabled"
        :placeholder="t('field.relation.placeholder')"
        :input-id="f.id"
        :invalid="f['aria-invalid'] === 'true'"
        :describedby="f['aria-describedby']"
        :required="f.required"
        @search="onSearch"
      />
    </template>
  </UiField>
</template>
