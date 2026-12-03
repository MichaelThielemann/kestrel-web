<script setup lang="ts">
import { computed } from 'vue'
import UiField from '../ui/Field.vue'
import UiRichtext from '../ui/Richtext.vue'
import type { FieldComponentProps } from '../../utils/field-component'
import { contentLang } from '../../utils/field-lang'
import { resolveRichtextConfig } from '../../utils/richtext-options'
import { editorFormContextKey } from '../../utils/editor-form-context'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const form = inject(editorFormContextKey, null)
const model = defineModel<string | null>()
const viewOnly = useViewOnly()
const required = computed(() => !!props.field.required)
const lang = computed(() => contentLang(props.field, props.locale))
const config = computed(() => resolveRichtextConfig(fieldIs(props.field, 'richtext') ? props.field.options : undefined))
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="error" :required="required">
    <template #default="f">
      <UiRichtext
        v-model="model"
        :disabled="disabled"
        :readonly="viewOnly"
        :locale="locale"
        :lang="lang"
        :config="config"
        :rebase-key="form?.baselineGeneration.value"
        :aria-label="name"
        :describedby="f['aria-describedby']"
        :invalid="f['aria-invalid'] === 'true'"
        :required="!!f.required"
      />
    </template>
  </UiField>
</template>
