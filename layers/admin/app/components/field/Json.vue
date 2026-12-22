<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextarea from '../ui/Textarea.vue'
import { fieldConstraints, tryParseJson } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { useT } from '#kestrel-admin/composables/useT'
import { contentLang } from '../../utils/field-lang'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const { t } = useT()
const viewOnly = useViewOnly()
const report = useHeldInput(() => props.fieldKey, () => props.name)
const model = defineModel<unknown>()
const c = computed(() => fieldConstraints(props.field))
const lang = computed(() => contentLang(props.field, props.locale))

const serialize = (v: unknown) => (v == null ? '' : JSON.stringify(v, null, 2))
const raw = ref(serialize(model.value))
const localError = ref<string | null>(null)

watch(model, (v) => {
  const current = tryParseJson(raw.value)
  if (!current.ok) {
    raw.value = serialize(v)
    localError.value = null
    report(false)
    return
  }
  if (JSON.stringify(v) !== JSON.stringify(current.value)) raw.value = serialize(v)
})

function onInput(value: string | null | undefined) {
  raw.value = value ?? ''
  if (raw.value.trim() === '') {
    localError.value = null
    report(false)
    model.value = null
    return
  }
  const parsed = tryParseJson(raw.value)
  if (parsed.ok) {
    localError.value = null
    report(false)
    model.value = parsed.value
  } else {
    localError.value = t('validation.invalidJson')
    report(true)
  }
}

const shownError = computed(() => localError.value ?? props.error ?? null)
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="shownError" :required="c.required">
    <template #default="f">
      <UiTextarea
        :model-value="raw"
        :rows="6"
        :lang="lang"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        v-bind="f"
        @update:model-value="onInput"
      />
    </template>
  </UiField>
</template>
