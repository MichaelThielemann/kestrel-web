<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextarea from '../ui/Textarea.vue'
import { fieldConstraints, tryParseJson } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { useT } from '#kestrel-admin/composables/useT'
import { contentLang } from '../../utils/field-lang'
import { excerptOf } from '../../utils/block-tree'
import { repeatedJsonKey } from '../../utils/json-keys'
import { roundsJsonNumbers } from '../../utils/number-text'
import { causeAndFix, invalidJsonText } from '../../utils/validation-text'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const { t } = useT()
const viewOnly = useViewOnly()
const model = defineModel<unknown>()
const c = computed(() => fieldConstraints(props.field))
const lang = computed(() => contentLang(props.field, props.locale))

const serialize = (v: unknown) => (v == null ? '' : JSON.stringify(v, null, 2))
const raw = ref(serialize(model.value))
const localError = ref<string | null>(null)

function refusalOf(text: string): string | null {
  if (!tryParseJson(text).ok) return invalidJsonText(t)
  if (roundsJsonNumbers(text)) return causeAndFix(t, t('validation.jsonRounded'), t('validation.jsonRounded.fix'))
  const repeated = repeatedJsonKey(text)
  if (repeated === undefined) return null
  return causeAndFix(
    t,
    repeated === '' ? t('validation.jsonRepeatedEmpty') : t('validation.jsonRepeated', { key: excerptOf(repeated) }),
    t('validation.jsonRepeated.fix'),
  )
}

const report = useHeldInput<string>(
  () => props.fieldKey,
  () => props.name,
  () => refusalOf(raw.value) ?? '',
  {
    listed: true,
    value: () => model.value,
    read: () => (localError.value === null ? null : { draft: raw.value, text: raw.value }),
    restore: (typed) => {
      raw.value = typed
      localError.value = refusalOf(typed)
    },
    reset: () => {
      raw.value = serialize(model.value)
      localError.value = null
    },
  },
)

watch(model, (v, before) => {
  const current = tryParseJson(raw.value)
  if (!current.ok || refusalOf(raw.value) !== null) {
    if (JSON.stringify(v ?? null) === JSON.stringify(before ?? null)) return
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
  localError.value = refusalOf(raw.value)
  if (parsed.ok && localError.value === null) {
    localError.value = null
    report(false)
    model.value = parsed.value
  } else {
    report(true)
  }
}

const rows = computed(() => (viewOnly.value ? Math.min(16, Math.max(1, raw.value.split('\n').length)) : 6))
const shownError = computed(() => localError.value ?? props.error ?? null)
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="shownError" :warning="gap" :required="c.required">
    <template #default="f">
      <UiTextarea
        :model-value="raw"
        class="field-json__value"
        :rows="rows"
        :lang="lang"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        v-bind="f"
        @update:model-value="onInput"
      />
    </template>
  </UiField>
</template>

<style lang="scss" scoped>
.field-json__value[readonly] {
  field-sizing: content;
  max-block-size: 22rem;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--k-border-strong) transparent;
}
</style>
