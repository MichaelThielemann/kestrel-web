<script setup lang="ts">
import { computed, inject, onErrorCaptured, ref, watch } from 'vue'
import { BLOCK_ERROR_MARK, type BlockErrorMark } from '../utils/block-error-mark'
import BlockGuard from '../utils/block-guard'
import { reportBlockError } from '../utils/render-problems'

const props = defineProps<{
  nodeProps: Record<string, unknown> | undefined
  editable?: boolean
  label: string
  labelLang?: string
  type: string
  nodeId?: string
  position: string
}>()

const previewMark = inject(BLOCK_ERROR_MARK, null)
const mark = computed<BlockErrorMark | null>(() => previewMark?.value ?? (props.editable ? { label: props.label, lang: props.labelLang } : null))
const names = computed(() => mark.value?.names)
const name = computed(() => (names.value !== undefined && Object.hasOwn(names.value.byType, props.type) ? names.value.byType[props.type] : undefined))
const failure = ref<string | null>(null)
const server = import.meta.server ? { app: useNuxtApp(), path: useRoute().path } : undefined

const isFailed = (): boolean => failure.value !== null

function fail(err: unknown): void {
  if (server !== undefined && !isFailed()) reportBlockError(server.app, { type: props.type, position: props.position, ...(props.nodeId === undefined ? {} : { id: props.nodeId }) }, server.path, err)
  failure.value = err instanceof Error ? err.message : String(err)
}

onErrorCaptured((err) => {
  fail(err)
  return false
})

watch(() => props.nodeProps, () => { failure.value = null }, { deep: true })
</script>

<template>
  <p v-if="failure !== null && mark" class="block-marker__error" role="alert"><strong v-if="name" :lang="names?.lang">{{ name }}</strong><span :lang="mark.lang">{{ mark.label }}</span> {{ failure }}</p>
  <BlockGuard v-else-if="failure === null" :failed="isFailed" :report="fail"><slot /></BlockGuard>
</template>
