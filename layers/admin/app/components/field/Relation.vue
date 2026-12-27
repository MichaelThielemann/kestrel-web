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
import { entryLimits, limitState } from '#kestrel-admin/utils/kestrel'
import { causeAndFix, pluralRule } from '../../utils/validation-text'
import { resolveLocalized } from '../../utils/localized'
import { missingFieldText } from '../../utils/refusal-lines'
import { useCollections } from '#kestrel-admin/composables/useCollections'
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
  cfg.value.many
    ? Array.isArray(model.value)
      ? model.value
      : []
    : typeof model.value === 'string'
      ? [model.value]
      : [],
)

const collection = computed(() => cfg.value.collection)
const locale = computed(() => props.locale)
const labelField = computed(() => cfg.value.label)

const form = inject(editorFormContextKey, null)
const editing = computed(() => form?.pageFieldsBindings.value)
const deps = useActionDeps()
const ownTree =
  editing.value !== undefined &&
  editing.value.collection === cfg.value.collection &&
  deps.capabilities.hasVerb(cfg.value.collection, 'tree')
    ? usePageTree(deps, cfg.value.collection)
    : undefined
if (ownTree !== undefined && editing.value?.id !== 'new') void ownTree.load()
const exclude = computed<ReadonlySet<string>>(() => {
  const id = editing.value?.id
  if (ownTree === undefined || id === undefined || id === 'new') return new Set()
  return new Set([id, ...descendantsOf(ownTree.nodes.value, id)])
})

const {
  options,
  selected,
  loading,
  error: loadFailed,
  errorText: loadError,
  onSearch,
  retry,
} = useRecordOptions(collection, ids, locale, labelField, exclude)
const { t, lang } = useT()
const viewOnly = useViewOnly()
const gone = computed(
  () => !cfg.value.many && props.fieldKey === PARENT_FIELD && form?.errorReasons[PARENT_FIELD] === 'parentMissing',
)
const shownSelected = computed<FieldOption[]>(() =>
  gone.value
    ? selected.value.map((o) => ({ value: o.value, label: t('combobox.not_found'), placeholder: true, missing: true }))
    : selected.value,
)
const max = computed(() => entryLimits(props.field).max)
const limit = computed(() => limitState(ids.value.length, max.value))
const atLimit = computed(() => limit.value.full || limit.value.over)
const limitReached = computed(() =>
  max.value !== undefined && atLimit.value
    ? t(`field.relation.limit_reached_${pluralRule(lang.value, max.value)}`, { count: max.value })
    : undefined,
)
const shownOptions = computed(() => {
  if (gone.value) return options.value.filter((o) => !selected.value.some((s) => s.value === o.value))
  return atLimit.value ? options.value.map((o) => ({ ...o, disabled: !ids.value.includes(o.value) })) : options.value
})
const missing = computed(() => {
  const n = selected.value.filter((option) => option.missing).length
  if (n === 0) return undefined
  if (!cfg.value.many) return missingFieldText(t, [collection.value])
  const rule = pluralRule(lang.value, n)
  return causeAndFix(t, t(`field.relation.missingInList_${rule}`, { n }), t(`field.relation.missingInList.fix_${rule}`))
})
const warning = computed(() => (limit.value.over ? props.gap : undefined) ?? missing.value ?? props.gap)
const { collections } = useCollections()
const counter = computed(() => {
  if (!cfg.value.many) return undefined
  if (max.value !== undefined)
    return t(`field.relation.count_of_${pluralRule(lang.value, max.value)}`, { n: ids.value.length, max: max.value })
  return ids.value.length
    ? t(`field.relation.count_${pluralRule(lang.value, ids.value.length)}`, { n: ids.value.length })
    : undefined
})
const placeholder = computed(() => {
  const singular = resolveLocalized(
    collections.value.find((c) => c.name === cfg.value.collection)?.label?.singular,
    lang.value,
  )
  return cfg.value.many && singular ? t('field.relation.add', { label: singular }) : t('field.relation.placeholder')
})
const selectedLabels = computed(() => shownSelected.value.map((option) => option.label))
</script>

<template>
  <UiField v-if="viewOnly && !cfg.many" :id="id" :label="name" :hint="hint" :error="error">
    <template #default="f">
      <UiTextInput :model-value="selectedLabels[0] ?? ''" readonly v-bind="f" />
    </template>
  </UiField>
  <UiFieldset v-else-if="viewOnly" :id="id" :label="name" :hint="hint" :error="error" :warning="gap">
    <template #default="f">
      <UiValueChips :class="f.class" :labels="selectedLabels" />
    </template>
  </UiFieldset>
  <UiField
    v-else
    :id="id"
    :label="name"
    :hint="hint"
    :counter="counter"
    :counter-warning="limit.over"
    :error="error"
    :warning="warning"
    :required="required"
  >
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
        :placeholder="placeholder"
        :input-id="f.id"
        :invalid="f['aria-invalid'] === 'true'"
        :warning="!!f.class"
        :describedby="f['aria-describedby']"
        :required="f.required"
        :text-lang="locale"
        :limit="limitReached"
        @search="onSearch"
        @retry="retry"
      />
    </template>
  </UiField>
</template>
