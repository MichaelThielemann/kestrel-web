<script setup lang="ts">
import { computed, inject } from 'vue'
import UiField from '../ui/Field.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiTextarea from '../ui/Textarea.vue'
import { fieldConstraints } from '#kestrel-admin/utils/kestrel'
import type { FieldComponentProps } from '../../utils/field-component'
import { contentLang } from '../../utils/field-lang'
import RedirectNote from '../RedirectNote.vue'
import { fieldNoteKey } from '../../utils/row-notes'
import { fieldCorrectionKey } from '../../utils/field-correction'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()
const c = computed(() => fieldConstraints(props.field))
const lang = computed(() => contentLang(props.field, props.locale))
const noteOf = inject(fieldNoteKey, null)
const notes = computed(() => noteOf?.(props.fieldKey ?? props.name) ?? {})
const note = computed(() => notes.value.warning)
const correction = inject(fieldCorrectionKey, null)?.(props.fieldKey ?? props.name)
const text = computed({ get: () => model.value ?? '', set: (value) => { model.value = value } })
const typed = correction && useCorrectedInput(text, correction)
const corrected = computed(() => (correction || notes.value.corrected ? typed?.note.value ?? notes.value.corrected ?? null : undefined))
const viewOnly = useViewOnly()
function describedBy(base: string | undefined): string | undefined {
  return [base, props.error ? undefined : note.value?.id].filter(Boolean).join(' ') || undefined
}
const counter = computed(() => (c.value.maxlength && !viewOnly.value ? `${(model.value ?? '').length} / ${c.value.maxlength}` : undefined))
const over = computed(() => c.value.maxlength !== undefined && (model.value ?? '').length > c.value.maxlength)
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="error" :warning="gap" :required="c.required" :counter="counter" :counter-warning="over" :note="corrected">
    <template #default="f">
      <UiTextarea
        v-if="c.multiline"
        v-model="model"
        :lang="lang"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        :maxlength="c.maxlength"
        :minlength="c.minlength"
        v-bind="f"
        :aria-describedby="describedBy(f['aria-describedby'])"
      />
      <UiTextInput
        v-else
        v-model="model"
        :lang="lang"
        :disabled="disabled && !viewOnly"
        :readonly="viewOnly"
        :maxlength="c.maxlength"
        :minlength="c.minlength"
        v-bind="f"
        :aria-describedby="describedBy(f['aria-describedby'])"
        @change="typed?.leave()"
      />
      <RedirectNote v-if="note && !error" :id="note.id" :text="note.text" :items="note.items" :more="note.more" />
    </template>
  </UiField>
</template>
