<script setup lang="ts">
import { computed } from 'vue'
import { linkAddressHint } from '../../utils/link-correction'
import UiField from './Field.vue'
import UiTextInput from './TextInput.vue'
import UiNoteLine from './NoteLine.vue'
import UiMessageLines from './MessageLines.vue'
import type { DisplayText } from '../../utils/display-text'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  inputId: string
  refused: boolean
  errorId: string
  note: string | null
  noText: DisplayText | null
}>()
const emit = defineEmits<{ typed: []; leave: []; apply: [] }>()
const url = defineModel<string>({ required: true })
const { t } = useT()
const hint = computed(() => {
  const [, scheme, rest = ''] = /^(mailto|tel):(.*)$/i.exec(url.value.trim()) ?? []
  return scheme === undefined ? undefined : linkAddressHint(t, rest, scheme.toLowerCase() === 'tel' ? 'tel' : 'email')
})
</script>

<template>
  <UiField
    :id="inputId"
    :label="t('richtext.linkTarget')"
    :note="note"
    :warning="hint"
    class="ui-rt-toolbar__link-target"
  >
    <template #default="f">
      <UiTextInput
        v-model="url"
        v-bind="f"
        type="text"
        inputmode="url"
        autocomplete="url"
        spellcheck="false"
        autocapitalize="off"
        autocorrect="off"
        :placeholder="t('richtext.urlPlaceholder')"
        :aria-invalid="refused || undefined"
        :aria-describedby="
          [refused ? errorId : undefined, f['aria-describedby']].filter(Boolean).join(' ') || undefined
        "
        @update:model-value="emit('typed')"
        @change="emit('leave')"
        @keydown.enter.prevent="emit('apply')"
      />
    </template>
  </UiField>
  <UiNoteLine
    v-if="refused"
    :id="errorId"
    tone="error"
    size="sm"
    toned
    class="ui-rt-toolbar__link-error"
    role="alert"
    >{{ t('richtext.linkSchemeRefused') }}</UiNoteLine
  >
  <UiNoteLine v-if="noText" tone="error" size="sm" toned as="div" class="ui-rt-toolbar__link-error" role="alert"
    ><UiMessageLines :text="noText"
  /></UiNoteLine>
</template>
