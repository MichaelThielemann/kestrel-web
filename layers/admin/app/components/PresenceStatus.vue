<script setup lang="ts">
import { presenceText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ names: readonly string[] }>()

const { t, lang } = useT()
const text = computed(() => presenceText(t, lang.value, props.names))
const format = computed(() => new Intl.ListFormat(lang.value, { style: 'short', type: 'unit' }))
const all = computed(() => format.value.format(props.names))
const options = computed(() => props.names.map((_, index) => ({ names: format.value.format(props.names.slice(0, index + 1)), more: props.names.length - index - 1 })))
const stub = computed(() => {
  const first = [...(props.names[0] ?? '')]
  return { names: first.length <= 5 ? first.join('') : `${first.slice(0, 4).join('')}…`, more: props.names.length - 1 }
})
const shown = ref(Number.POSITIVE_INFINITY)
const compact = ref(false)
const line = computed(() => options.value[Math.min(shown.value, options.value.length) - 1] ?? { names: '', more: 0 })
const box = ref<HTMLElement | null>(null)
const probes = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null
let stopWatch: (() => void) | null = null
let frame: number | null = null
let disposed = false

function measure(): void {
  const button = box.value?.parentElement
  const rows = probes.value?.children
  if (!box.value || !button || !rows || rows.length === 0) return
  button.setAttribute('data-measuring', '')
  const room = box.value.clientWidth
  button.removeAttribute('data-measuring')
  const widths = Array.from(rows, (row) => (row instanceof HTMLElement ? row.offsetWidth : 0))
  const fitting = widths.slice(1).filter((width) => width <= room).length
  compact.value = fitting === 0 && (widths[0] ?? 0) > room
  shown.value = Math.max(1, fitting)
}

function remeasure(): void {
  if (frame !== null) cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    frame = null
    measure()
  })
}

function watched(el: HTMLElement): HTMLElement[] {
  const button = el.parentElement
  const bar = el.closest<HTMLElement>('.admin-bar')
  return [button, bar].filter((item): item is HTMLElement => item !== null)
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(remeasure)
  stopWatch = watch([box, () => props.names], ([el], [previous]) => {
    if (previous && previous !== el) watched(previous).forEach((item) => observer?.unobserve(item))
    if (el) watched(el).forEach((item) => observer?.observe(item))
    void nextTick(measure)
  }, { immediate: true, flush: 'post' })
  void document.fonts?.ready.then(() => {
    if (!disposed) measure()
  })
})

onUnmounted(() => {
  disposed = true
  if (frame !== null) cancelAnimationFrame(frame)
  frame = null
  stopWatch?.()
  stopWatch = null
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <KestrelUiLiveStatus :message="text" />
  <KestrelUiTooltip v-if="text" side="bottom" touch>
    <KestrelUiButton variant="bare" class="presence-status" :class="{ 'presence-status--compact': compact }" :aria-label="text">
      <KestrelUiIcon name="users" :size="14" class="presence-status__icon" />
      <span ref="box" class="presence-status__text">
        <span class="presence-status__sizer" aria-hidden="true">{{ all }}</span>
        <span class="presence-status__line"><span class="presence-status__names">{{ line.names }}</span><span v-if="line.more > 0" class="presence-status__more">+{{ line.more }}</span></span>
      </span>
      <span class="presence-status__count">{{ names.length }}</span>
      <span ref="probes" class="presence-status__probes" aria-hidden="true">
        <span v-for="(option, index) in [stub, ...options]" :key="index" class="presence-status__probe"><span>{{ option.names }}</span><span v-if="option.more > 0">+{{ option.more }}</span></span>
      </span>
    </KestrelUiButton>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .presence-status {
    position: relative;
    display: inline-flex;
    flex: 0 100000 auto;
    align-items: center;
    gap: var(--k-space-6);
    min-width: calc(14px + 2 * var(--k-space-4));
    max-width: 28ch;
    padding: 0 var(--k-space-4);
    border: 0;
    border-radius: var(--k-radius-sm);
    background: none;
    color: var(--k-text);
    font: inherit;
    cursor: default;
    @include mixins.focus-ring;

    &__icon {
      flex: none;
      color: var(--k-text-secondary);
    }

    &__text {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, max-content);
      min-width: 0;
    }

    &__sizer,
    &__line,
    &__count,
    &__probe {
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-medium);
      line-height: var(--k-leading-sm);
      white-space: nowrap;
    }

    &__sizer {
      overflow: hidden;
      opacity: 0;
    }

    &__line {
      position: absolute;
      inset: 0;
      display: flex;
      gap: var(--k-space-4);
      min-width: 0;
    }

    &__names {
      overflow: hidden;
      min-width: 0;
      text-overflow: ellipsis;
    }

    &__more,
    &__count {
      flex: none;
      font-variant-numeric: tabular-nums;
    }

    &__count {
      display: none;
    }

    &--compact:not([data-measuring]) {
      min-width: max-content;
    }

    &--compact:not([data-measuring]) .presence-status__text {
      display: none;
    }

    &--compact:not([data-measuring]) .presence-status__count {
      display: inline;
    }

    &__probes {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 0;
      width: 0;
      overflow: hidden;
      opacity: 0;
      pointer-events: none;
    }

    &__probe {
      display: inline-flex;
      gap: var(--k-space-4);
    }
  }
}
</style>
