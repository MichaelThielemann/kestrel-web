<script setup lang="ts">
import { computed, getCurrentInstance, inject, onErrorCaptured, onMounted, provide, ref, watch } from 'vue'
import {
  BLOCK_ERROR_MARK,
  blockFailure,
  markedBlockName,
  type BlockErrorMark,
  type BlockFailure,
} from '../utils/block-error-mark'
import BlockGuard, { isLeftOut } from '../utils/block-guard'
import { reportBlockError } from '../utils/render-problems'
import { BLOCK_CONTENT } from '../utils/text-source'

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
const mark = computed<BlockErrorMark | null>(
  () => previewMark?.value ?? (props.editable ? { label: props.label, lang: props.labelLang } : null),
)
const name = computed(() => markedBlockName(mark.value?.names, props.type, props.nodeId))
const failure = ref<BlockFailure | null>(null)
const cause = computed(() => (failure.value === null ? undefined : mark.value?.causes?.[failure.value.cause]))
const server = import.meta.server ? { app: useNuxtApp(), path: useRoute().path } : undefined
const leftOut = ref(import.meta.client && isLeftOut(getCurrentInstance()?.vnode.el))

const place = {
  type: props.type,
  position: props.position,
  ...(props.nodeId === undefined ? {} : { id: props.nodeId }),
}
if (import.meta.server) provide(BLOCK_CONTENT, { place, props: props.nodeProps })

const isFailed = (): boolean => failure.value !== null

function fail(err: unknown): void {
  if (!isFailed()) {
    if (server === undefined)
      console.error(`kestrel: block ${JSON.stringify(props.type)} (position ${props.position}) failed to render:`, err)
    else reportBlockError(server.app, place, server.path, err)
  }
  failure.value = blockFailure(err, import.meta.dev)
}

onErrorCaptured((err) => {
  fail(err)
  return false
})

onMounted(() => {
  leftOut.value = false
})
watch(
  () => props.nodeProps,
  () => {
    failure.value = null
  },
  { deep: true },
)
</script>

<template>
  <p v-if="failure !== null && mark" class="block-marker__error" role="alert">
    <strong v-if="name" :lang="mark.names?.lang">{{ name }}</strong><span :lang="mark.lang">{{ mark.label }}</span
    ><template v-if="cause"
      >{{ ' ' }}<span :lang="cause.lang">{{ cause.text }}</span></template
    ><template v-if="failure.message"
      >{{ ' ' }}<code>{{ failure.message }}</code></template
    >
  </p>
  <BlockGuard v-else-if="failure === null && !leftOut" :failed="isFailed" :report="fail"><slot /></BlockGuard>
</template>
