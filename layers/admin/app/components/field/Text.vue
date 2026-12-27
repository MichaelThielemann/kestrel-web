<script setup lang="ts">
import { computed, inject } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiTextarea from '../ui/Textarea.vue'
import UiLiveStatus from '../ui/LiveStatus.vue'
import { fieldConstraints } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { contentLang } from '../../utils/field-lang'
import RedirectNote from '../RedirectNote.vue'
import { fieldNoteKey } from '../../utils/row-notes'
import { typedText } from '../../utils/typed-names'
import { fieldCorrectionKey } from '../../utils/field-correction'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useTextLimit } from '#kestrel-admin/composables/useTextLimit'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()
const c = computed(() => fieldConstraints(props.field))
const lang = computed(() => contentLang(props.field, props.locale))
const noteOf = inject(fieldNoteKey, null)
const notes = computed(() => noteOf?.(props.fieldKey ?? props.name) ?? {})
const note = computed(() => notes.value.warning)
const correction = inject(fieldCorrectionKey, null)?.(props.fieldKey ?? props.name)
const text = computed({
  get: () => model.value ?? '',
  set: (value) => {
    model.value = value
  },
})
const cleanable = computed(() => ({
  value: model.value,
  multiline: c.value.multiline,
  disabled: props.disabled,
  write: (value: string) => {
    model.value = value
  },
}))
const typed = useCorrectedInput(text, correction ?? typedText)
const viewOnly = useViewOnly()
const corrected = computed(() => typed.note.value ?? notes.value.corrected ?? (viewOnly.value ? undefined : null))
function describedBy(base: string | undefined): string | undefined {
  return [base, props.error ? undefined : note.value?.id].filter(Boolean).join(' ') || undefined
}
const { counter, warning, over, spoken } = useTextLimit(
  () => model.value,
  () => (viewOnly.value ? undefined : c.value.maxlength),
  () => props.name,
)
</script>

<template>
  <UiField
    :id="id"
    :label="name"
    :hint="hint"
    :error="error"
    :warning="gap ?? warning"
    :required="c.required"
    :counter="counter"
    :counter-warning="over"
    :note="corrected"
    :cleanable="cleanable"
  >
    <template #default="f">
      <UiTextarea
        v-if="c.multiline"
        v-model="model"
        :lang="lang"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        :minlength="c.minlength"
        v-bind="f"
        :aria-describedby="describedBy(f['aria-describedby'])"
        @change="typed.leave()"
      />
      <UiTextInput
        v-else
        v-model="model"
        :lang="lang"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        :minlength="c.minlength"
        v-bind="f"
        :aria-describedby="describedBy(f['aria-describedby'])"
        @change="typed.leave()"
      />
      <UiLiveStatus v-if="counter !== undefined" :message="spoken" />
      <RedirectNote v-if="note && !error" :id="note.id" :text="note.text" :items="note.items" :more="note.more" />
    </template>
  </UiField>
</template>
