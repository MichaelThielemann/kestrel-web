<script setup lang="ts">
import { LENGTH_LIMITS } from '@michaelthielemann/kestrel-contracts/helpers/length-limits'
import { useTextLimit } from '#kestrel-admin/composables/useTextLimit'
import type { CleanableText } from '#kestrel-admin/composables/useControlHint'
import type { TextOriginKind } from '../utils/text-origin'

const props = defineProps<{
  id?: string
  label: string
  hint?: string
  warning?: string | null
  origin: TextOriginKind | null
  text: string
  cleanable?: CleanableText
}>()
const {
  counter,
  warning: tooLong,
  over,
  spoken,
} = useTextLimit(
  () => props.text,
  () => LENGTH_LIMITS.mediaText,
  () => props.label,
)
</script>

<template>
  <KestrelUiField
    :id="id"
    :label="label"
    :hint="hint"
    :warning="tooLong ?? warning"
    :counter-warning="over"
    :cleanable="cleanable"
  >
    <template #aside>{{ counter }} <KestrelMediaTextOriginBadge :kind="origin" /></template>
    <template #default="f">
      <slot v-bind="f" />
      <KestrelUiLiveStatus :message="spoken" />
    </template>
  </KestrelUiField>
</template>
