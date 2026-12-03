<script setup lang="ts">
import { computed, inject, onUnmounted, ref, watch } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextarea from '../ui/Textarea.vue'
import { fieldConstraints, tryParseJson } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<FieldComponentProps>()
const { t } = useT()
const form = inject(editorFormContextKey, null)
const scope = inject(fieldScopeKey, null)
const token = Symbol('json-input')
let reportedKey: string | null = null

function report(invalid: boolean) {
  if (!form) return
  const key = invalid ? (scope ?? props.fieldKey) : reportedKey
  if (!key) return
  form.markInvalid(key, token, invalid, props.name)
  reportedKey = invalid ? key : null
}
onUnmounted(() => report(false))
const model = defineModel<unknown>()
const c = computed(() => fieldConstraints(props.field))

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
        :disabled="disabled"
        v-bind="f"
        @update:model-value="onInput"
      />
    </template>
  </UiField>
</template>
