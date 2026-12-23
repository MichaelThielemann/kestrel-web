<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'
import { clampRailWidth, RAIL_WIDTH } from '../utils/rail'

const props = defineProps<{ width: number | null }>()
const emit = defineEmits<{ resize: [px: number]; reset: []; drag: [active: boolean] }>()

const { t } = useT()
const handle = ref<HTMLElement | null>(null)
const themeWidth = ref<number>(RAIL_WIDTH.standard)
const now = computed(() => props.width ?? themeWidth.value)
const dragging = ref(false)
let grab = { x: 0, width: 0, direction: 1 }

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
  grab = { x: event.clientX, width: now.value, direction: getComputedStyle(element).direction === 'rtl' ? -1 : 1 }
  dragging.value = true
  emit('drag', true)
}

function onPointerMove(event: PointerEvent) {
  if (dragging.value) emit('resize', grab.width + (event.clientX - grab.x) * grab.direction)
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
  emit('resize', target)
}
</script>

<template>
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
    :aria-valuemax="RAIL_WIDTH.max"
    :aria-valuenow="now"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="endDrag"
    @pointercancel="endDrag"
    @lostpointercapture="endDrag"
    @keydown="onKeydown"
    @dblclick="emit('reset')"
  />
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
