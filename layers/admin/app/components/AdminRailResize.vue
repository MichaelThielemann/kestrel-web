<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { clampRailWidth, nextRailStop, RAIL_WIDTH } from '../utils/rail'

const props = defineProps<{ width: number | null; limit: number }>()
const emit = defineEmits<{ resize: [px: number]; drag: [active: boolean] }>()

const CLICK_SLOP_PX = 3

const { t } = useT()
const handle = ref<HTMLElement | null>(null)
const themeWidth = ref<number>(RAIL_WIDTH.standard)
const now = computed(() => props.width ?? Math.min(themeWidth.value, props.limit))
const dragging = ref(false)
let grab = { x: 0, width: 0, direction: 1, moved: false }

onMounted(() => {
  if (!handle.value) return
  const token = Number.parseFloat(getComputedStyle(handle.value).getPropertyValue('--k-w-rail'))
  if (Number.isFinite(token)) themeWidth.value = clampRailWidth(token)
})

function onPointerDown(event: PointerEvent) {
  const element = handle.value
  if (!element || event.button !== 0) return
  event.preventDefault()
  if (typeof element.setPointerCapture === 'function') element.setPointerCapture(event.pointerId)
  grab = {
    x: event.clientX,
    width: now.value,
    direction: getComputedStyle(element).direction === 'rtl' ? -1 : 1,
    moved: false,
  }
  dragging.value = true
  emit('drag', true)
}

function resizeTo(px: number) {
  emit('resize', Math.min(px, props.limit))
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  const travelled = (event.clientX - grab.x) * grab.direction
  grab.moved ||= Math.abs(travelled) >= CLICK_SLOP_PX
  if (grab.moved) resizeTo(grab.width + travelled)
}

function onPointerUp() {
  if (dragging.value && !grab.moved) resizeTo(nextRailStop(now.value, props.limit))
  endDrag()
}

function endDrag() {
  if (!dragging.value) return
  dragging.value = false
  emit('drag', false)
}

onBeforeUnmount(endDrag)

function onKeydown(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const targets: Partial<Record<string, number>> = {
    ArrowLeft: now.value - RAIL_WIDTH.step,
    ArrowRight: now.value + RAIL_WIDTH.step,
    Home: RAIL_WIDTH.min,
    End: RAIL_WIDTH.max,
  }
  const target = targets[event.key]
  if (target === undefined) return
  event.preventDefault()
  resizeTo(target)
}
</script>

<template>
  <KestrelUiTooltip side="right">
    <div
      ref="handle"
      class="rail__resize"
      :class="{ 'rail__resize--dragging': dragging }"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      aria-controls="admin-rail"
      :aria-label="t('a11y.railResize')"
      :aria-valuemin="RAIL_WIDTH.min"
      :aria-valuemax="limit"
      :aria-valuenow="now"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="endDrag"
      @lostpointercapture="endDrag"
      @keydown="onKeydown"
    />
    <template #content>{{ t('a11y.railResizeHint') }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .rail__resize {
    position: absolute;
    inset-block: 0;
    inset-inline-end: calc(-1 * (var(--k-space-6) + var(--k-line)));
    z-index: 1;
    width: var(--k-space-24);
    cursor: col-resize;
    touch-action: none;
    user-select: none;

    &::after {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-end: var(--k-space-6);
      border-inline-start: var(--k-line-strong) solid var(--k-accent);
      display: none;
    }

    &:hover::after,
    &:focus-visible::after,
    &--dragging::after {
      display: block;
    }

    &:focus-visible {
      outline: none;
    }
  }
}
</style>
