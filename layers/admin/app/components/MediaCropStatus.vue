<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { StatusLine } from '../utils/crop-advice'
import type { DisplayText } from '../utils/display-text'
import { fieldText } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{ lines?: readonly StatusLine[]; error?: DisplayText; errorTone?: 'warning' | null }>(),
  { lines: () => [], error: '', errorTone: null },
)

const { t } = useT()
const ANNOUNCE_DELAY = 700
const CLEAR_DELAY = 3000
const spoken = ref('')
const advice = computed(() => props.lines.map((line) => line.text).join(' '))
let timer: ReturnType<typeof setTimeout> | null = null

function clearTimer(): void {
  if (timer !== null) clearTimeout(timer)
  timer = null
}

function later(delay: number, run: () => void): void {
  clearTimer()
  timer = setTimeout(() => {
    timer = null
    run()
  }, delay)
}

const stopAdvice = watch(advice, (text) => {
  spoken.value = ''
  later(ANNOUNCE_DELAY, () => {
    spoken.value = text
    if (text)
      later(CLEAR_DELAY, () => {
        spoken.value = ''
      })
  })
})
const root = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null

onMounted(() => {
  const status = root.value
  const column = status?.parentElement
  if (!status || !column || typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(() => column.style.setProperty('scroll-padding-bottom', `${status.offsetHeight}px`))
  observer.observe(status)
})

onUnmounted(() => {
  stopAdvice()
  clearTimer()
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div ref="root" class="media-crop-status" data-test="crop-status">
    <KestrelUiAlert v-if="error" :variant="errorTone ?? 'error'" live="off" data-test="crop-error">
      <KestrelUiMessageLines :text="error" />
    </KestrelUiAlert>
    <slot name="state" />
    <KestrelUiNoteLine
      v-for="line in lines"
      :key="line.id"
      as="div"
      :tone="line.tone"
      class="media-crop-status__line"
      v-bind="line.attrs"
    >
      <KestrelUiMessageLines :text="fieldText(t, line.text) ?? ''" />
    </KestrelUiNoteLine>
    <div v-if="$slots.action" class="media-crop-status__action"><slot name="action" /></div>
    <KestrelUiLiveStatus :message="spoken" />
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/crop-stage';

.media-crop-status {
  position: sticky;
  bottom: 0;
  z-index: 1;
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--k-space-6);
  min-height: 5.5rem;
  margin-bottom: calc(-1 * var(--k-space-8));
  padding-block: var(--k-space-8);
  border-top: 1px solid var(--k-border);
  background: var(--k-bg-surface);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  @media (max-width: crop-stage.$narrow) {
    position: static;
  }
}
</style>
