<script setup lang="ts">
import { computed, useAttrs } from 'vue'
import { typedText } from '../utils/typed-names'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { useLengthLimit } from '#kestrel-admin/composables/useLengthLimit'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ kind: 'tool' | 'model'; held?: string; disabled?: boolean; readonly?: boolean }>()
const value = defineModel<string>({ required: true })
const emit = defineEmits<{ submit: [] }>()

const { t } = useT()
const attrs = useAttrs()
const { note, leave, settle } = useCorrectedInput(value, typedText)
const { counter, over, error } = useLengthLimit({
  kind: () => props.kind,
  value: () => value.value,
  held: () => props.held,
})
const text = computed(() =>
  props.kind === 'tool'
    ? { label: t('mediaViewer.tool'), hint: t('mediaViewer.toolHint') }
    : { label: t('mediaViewer.model') },
)

function submit() {
  settle()
  emit('submit')
}
</script>

<template>
  <KestrelUiField v-bind="text" :error="error" :note="note" :counter="counter" :counter-warning="over">
    <template #default="f">
      <KestrelUiTextInput
        v-model="value"
        :disabled="disabled"
        :readonly="readonly"
        v-bind="{ ...f, ...attrs }"
        @keydown.enter="submit"
        @change="leave"
      />
    </template>
  </KestrelUiField>
</template>
