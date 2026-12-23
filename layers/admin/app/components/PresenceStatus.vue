<script setup lang="ts">
import { presenceText } from '../utils/presence-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{
  names: readonly string[]
  enabled?: boolean
}>(), { enabled: false })

const { t, lang } = useT()
const text = computed(() => presenceText(t, lang.value, props.names))
const format = computed(() => new Intl.ListFormat(lang.value, { style: 'short', type: 'unit' }))
const options = computed(() => props.names.map((_, index) => ({ names: format.value.format(props.names.slice(0, index + 1)), more: props.names.length - index - 1 })))
const stub = computed(() => {
  const first = [...(props.names[0] ?? '')]
  return { names: first.length <= 5 ? first.join('') : `${first.slice(0, 4).join('')}…`, more: props.names.length - 1 }
})
const shown = ref(Number.POSITIVE_INFINITY)
const compact = ref(false)
const line = computed(() => options.value[Math.min(shown.value, options.value.length) - 1] ?? { names: '', more: 0 })
const visible = computed(() => (compact.value ? String(props.names.length) : `${line.value.names}${line.value.more > 0 ? ` +${line.value.more}` : ''}`))
const label = computed(() => `${visible.value} – ${text.value}`)
const slot = ref<HTMLElement | null>(null)
const probes = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null
let stopWatch: (() => void) | null = null
let frame: number | null = null
let disposed = false

function chromeOf(button: Element | null): number {
  if (!(button instanceof HTMLElement)) return 0
  const style = getComputedStyle(button)
  const icon = button.querySelector<HTMLElement | SVGElement>('.presence-status__icon')
  const width = icon instanceof HTMLElement ? icon.offsetWidth : (icon?.getBoundingClientRect().width ?? 0)
  return width + (parseFloat(style.columnGap) || 0) + (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
}

function measure(): void {
  const rows = probes.value?.children
  if (!slot.value || !rows || rows.length === 0) return
  const room = slot.value.clientWidth - chromeOf(slot.value.querySelector('.presence-status'))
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

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') observer = new ResizeObserver(remeasure)
  stopWatch = watch([slot, () => props.names], ([el], [previous]) => {
    if (previous && previous !== el) observer?.unobserve(previous)
    if (el) observer?.observe(el)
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
  <span v-if="enabled || text" ref="slot" class="presence-slot">
    <KestrelUiTooltip v-if="text" side="bottom" touch>
      <KestrelUiButton variant="bare" class="presence-status" :class="{ 'presence-status--compact': compact }" :aria-label="label" :aria-describedby="undefined">
        <KestrelUiIcon name="users" :size="14" class="presence-status__icon" />
        <span v-if="compact" class="presence-status__count">{{ names.length }}</span>
        <span v-else class="presence-status__line"><span class="presence-status__names">{{ line.names }}</span><span v-if="line.more > 0" class="presence-status__more">+{{ line.more }}</span></span>
      </KestrelUiButton>
      <template #content>{{ text }}</template>
    </KestrelUiTooltip>
    <span v-if="text" ref="probes" class="presence-slot__probes" aria-hidden="true">
      <span v-for="(option, index) in [stub, ...options]" :key="index" class="presence-slot__probe"><span>{{ option.names }}</span><span v-if="option.more > 0">+{{ option.more }}</span></span>
    </span>
  </span>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .presence-slot {
    --presence-slot-wide: calc(14px + 2 * var(--k-space-6) + 2 * var(--k-space-4) + 16ch);

    position: relative;
    display: inline-flex;
    flex: 1 1 0;
    align-items: center;
    min-width: calc(14px + var(--k-space-6) + 2 * var(--k-space-4) + 2ch);
    max-width: var(--presence-slot-wide);
    contain: inline-size;
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-sm);

    @media (min-width: 1100px) {
      flex: none;
      width: calc(14px + 2 * var(--k-space-6) + 2 * var(--k-space-4) + 6ch);
    }

    @media (min-width: 1680px) {
      width: var(--presence-slot-wide);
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
      white-space: nowrap;
    }
  }

  .record-actions .presence-slot:empty {
    display: none;
  }

  [data-presence='measure'] {
    .record-actions .presence-slot {
      display: none;
    }

    .record-title--fit .record-title__text {
      min-width: calc(12ch + var(--k-space-10));
    }
  }

  [data-presence='own'] .record-actions .presence-slot {
    display: inline-flex;
  }

  [data-presence='own'],
  [data-presence='compact'] {
    .record-actions .presence-slot {
      flex: none;
      width: var(--k-h-target-min);
      min-width: 0;
    }

    .record-actions .presence-status {
      justify-content: center;
      gap: var(--k-space-2);
      width: 100%;
      padding: 0;
    }
  }

  [data-presence='compact'] .record-title--fit .record-title__text {
    min-width: calc(12ch - var(--k-space-16) - var(--k-space-2));
  }

  @media (max-width: 40rem) {
    .admin-bar__head:has(.presence-status) {
      .presence-slot {
        min-width: var(--k-h-target-min);
      }

      .presence-status {
        justify-content: center;
        gap: var(--k-space-2);
        min-width: var(--k-h-target-min);
        min-height: var(--k-h-target-min);
        padding: 0;
      }

      .record-title--fit .record-title__text {
        min-width: 6ch;
      }
    }
  }

  .presence-status {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-6);
    min-width: 0;
    max-width: 100%;
    padding: 0 var(--k-space-4);
    border: 0;
    border-radius: var(--k-radius-sm);
    background: none;
    color: var(--k-text);
    font: inherit;
    white-space: nowrap;
    cursor: default;
    @include mixins.focus-ring;

    &__icon {
      flex: none;
      color: var(--k-text-secondary);
    }

    &__line {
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
  }
}
</style>
