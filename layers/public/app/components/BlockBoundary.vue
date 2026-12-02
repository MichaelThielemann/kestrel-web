<script setup lang="ts">
import { onErrorCaptured, ref, watch } from 'vue'
import { reportBlockError } from '../utils/render-problems'

const props = defineProps<{
  nodeProps: Record<string, unknown> | undefined
  editable?: boolean
  label: string
  labelLang?: string
  type: string
}>()

const failure = ref<string | null>(null)
const server = import.meta.server ? { app: useNuxtApp(), path: useRoute().path } : undefined

onErrorCaptured((err) => {
  failure.value = err instanceof Error ? err.message : String(err)
  if (server !== undefined) reportBlockError(server.app, props.type, server.path, err)
  return false
})

watch(() => props.nodeProps, () => { failure.value = null }, { deep: true })
</script>

<template>
  <p v-if="failure && editable" class="block-marker__error" role="alert"><span :lang="labelLang">{{ label }}</span> {{ failure }}</p>
  <slot v-else-if="!failure" />
</template>
