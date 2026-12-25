<script setup lang="ts">
import { ref, computed, onMounted, toRef } from 'vue'
import UiSelect from '../ui/Select.vue'
import UiCombobox from '../ui/Combobox.vue'
import UiTextInput from '../ui/TextInput.vue'
import LinkOpen from './LinkOpen.vue'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { useRecordOptions } from '../../composables/useRecordOptions'
import { resolveLocalized } from '../../utils/localized'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()

const props = defineProps<{
  collections?: string[]
  locale: string
  disabled?: boolean
  inputId?: string
  invalid?: boolean
  warning?: boolean
  describedby?: string
  required?: boolean
  name?: string
}>()

const collection = defineModel<string | null>('collection')
const recordId = defineModel<string | null>('recordId')

const { collections: allCollections } = useCollections()

const collectionOptions = computed(() =>
  allCollections.value
    .filter((c) => c.mode === 'multi' && (!props.collections || props.collections.includes(c.name)))
    .map((c) => ({
      value: c.name,
      label: resolveLocalized(c.label?.plural, lang.value) ?? resolveLocalized(c.label?.singular, lang.value) ?? c.name,
    })),
)
const showSelect = ref(false)

onMounted(() => {
  if (collectionOptions.value.length === 1) collection.value ||= collectionOptions.value[0]!.value
  showSelect.value = collectionOptions.value.length > 1
})

function onPickCollection(value: string | null | undefined) {
  collection.value = value ?? null
  recordId.value = null
}

const coll = computed(() => collection.value ?? '')
const ids = computed(() => (recordId.value != null ? [recordId.value] : []))
const { options, selected, loading, error: loadFailed, errorText: loadError, onSearch, retry } = useRecordOptions(coll, ids, toRef(props, 'locale'))

const viewOnly = useViewOnly()
const openPath = computed(() => {
  const target = selected.value[0]
  if (!collection.value || target === undefined || target.placeholder) return undefined
  return `/admin/${encodeURIComponent(collection.value)}/${encodeURIComponent(target.value)}?locale=${encodeURIComponent(props.locale)}`
})
const readOnlyText = computed(() => {
  const record = selected.value.find((option) => option.value === recordId.value)?.label ?? ''
  const area = collectionOptions.value.find((option) => option.value === collection.value)?.label ?? ''
  return showSelect.value && area && record ? `${area}: ${record}` : record
})
</script>

<template>
  <div class="ui-link-internal">
    <div v-if="viewOnly" class="ui-link__text-wrap">
      <UiTextInput
        :id="inputId"
        :model-value="readOnlyText"
        readonly
        :aria-describedby="describedby"
      />
      <div v-if="openPath" class="ui-link__text-suffix">
        <LinkOpen :to="openPath" icon="file-text" :name="name ?? ''" />
      </div>
    </div>
    <UiSelect
      v-else-if="showSelect"
      :model-value="collection"
      :options="collectionOptions"
      :disabled="disabled"
      :placeholder="t('field.linkPicker.chooseCollection')"
      :class="{ 'is-warning': warning }"
      :aria-label="t('field.linkPicker.collectionLabel')"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedby"
      @update:model-value="onPickCollection"
    />
    <UiCombobox
      v-if="!viewOnly"
      v-model="recordId"
      :options="options"
      :selected="selected"
      :loading="loading"
      :load-failed="loadFailed"
      :load-error="loadError"
      :multiple="false"
      :disabled="disabled || !collection"
      :input-id="inputId"
      :aria-label="t('field.linkPicker.searchRecords')"
      :invalid="invalid"
      :warning="warning"
      :describedby="describedby"
      :required="required"
      :text-lang="locale"
      :placeholder="t('field.linkPicker.searchRecords')"
      @search="onSearch"
      @retry="retry"
    >
      <template #suffix>
        <slot name="suffix" />
      </template>
    </UiCombobox>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-link-internal {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
  }
}
</style>
