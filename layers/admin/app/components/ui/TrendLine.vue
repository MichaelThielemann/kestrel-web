<script lang="ts">
import { computed } from 'vue'

/** One value of a curve at `at`. Its line starts at `from`: the `at` of the point before it, or later where a gap lies between them. */
export interface TrendPoint {
  from: number
  at: number
  value: number
}

/** A line across the curve at `value`, with its text at the scale. */
export interface TrendLevel {
  value: number
  label: string
}
</script>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    label: string
    summary: string
    from: number
    to: number
    top: number
    points: readonly TrendPoint[]
    gaps?: readonly { from: number; to: number }[]
    bound?: TrendLevel
    limit?: TrendLevel
    ticks: { top: string; bottom: string; start: string; end: string }
  }>(),
  { gaps: () => [], bound: undefined, limit: undefined },
)

const active = defineModel<number | null>('active', { default: null })

const COVERS_TOP = 80

const round = (value: number): number => Math.round(value * 100) / 100
const x = (at: number): number => round(((at - props.from) / Math.max(props.to - props.from, 1)) * 100)
const height = (value: number): number => round((Math.min(Math.max(value, 0), props.top) / props.top) * 100)

const runs = computed(() => {
  const all: [x: number, y: number][][] = []
  props.points.forEach((point, i) => {
    const y = round(100 - height(point.value))
    if (i === 0 || point.from > (props.points[i - 1]?.at ?? 0)) all.push([[x(point.from), y]])
    all.at(-1)?.push([x(point.at), y])
  })
  return all
})
const line = computed(() => runs.value.map((run) => `M${run.map(([px, py]) => `${px} ${py}`).join('L')}`).join(''))
const area = computed(() =>
  runs.value
    .map(
      (run) =>
        `M${run[0]?.[0] ?? 0} 100L${run.map(([px, py]) => `${px} ${py}`).join('L')}L${run.at(-1)?.[0] ?? 0} 100Z`,
    )
    .join(''),
)
const stretches = computed(() =>
  props.gaps.map((gap) => ({ left: `${x(gap.from)}%`, width: `${round(x(gap.to) - x(gap.from))}%` })),
)
const boundAt = computed(() => (props.bound ? height(props.bound.value) : null))
const limitAt = computed(() => (props.limit ? height(props.limit.value) : null))
const topCovered = computed(() => [boundAt.value, limitAt.value].some((at) => at !== null && at >= COVERS_TOP))
const marked = computed(() => props.points.find((point) => point.at === active.value) ?? null)

function nearest(at: number): number | null {
  if (props.gaps.some((gap) => at > gap.from && at < gap.to)) return null
  let found: number | null = null
  for (const point of props.points)
    if (found === null || Math.abs(point.at - at) < Math.abs(found - at)) found = point.at
  return found
}

function onPointer(event: PointerEvent) {
  if (!(event.currentTarget instanceof Element)) return
  const box = event.currentTarget.getBoundingClientRect()
  if (box.width > 0)
    active.value = nearest(props.from + ((event.clientX - box.left) / box.width) * (props.to - props.from))
}
</script>

<template>
  <div class="ui-trend">
    <div class="ui-trend__scale" aria-hidden="true">
      <span v-if="!topCovered" class="ui-trend__tick" style="bottom: 100%">{{ ticks.top }}</span>
      <span v-if="limit && limitAt !== null" class="ui-trend__tick" :style="{ bottom: `${limitAt}%` }">{{
        limit.label
      }}</span>
      <span v-if="bound && boundAt !== null" class="ui-trend__tick" :style="{ bottom: `${boundAt}%` }">{{
        bound.label
      }}</span>
      <span class="ui-trend__tick" style="bottom: 0">{{ ticks.bottom }}</span>
    </div>
    <div
      class="ui-trend__plot"
      role="img"
      :aria-label="`${label}: ${summary}`"
      @pointerdown="onPointer"
      @pointermove="onPointer"
      @pointerleave="active = null"
    >
      <span v-for="(stretch, i) in stretches" :key="i" class="ui-trend__gap" :style="stretch" />
      <svg
        class="ui-trend__curve"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path class="ui-trend__area" :d="area" />
        <path class="ui-trend__line" :d="line" vector-effect="non-scaling-stroke" />
      </svg>
      <span v-if="limitAt !== null" class="ui-trend__limit" :style="{ bottom: `${limitAt}%` }" />
      <span v-if="boundAt !== null" class="ui-trend__bound" :style="{ bottom: `${boundAt}%` }" />
      <template v-if="marked">
        <span class="ui-trend__cursor" :style="{ left: `${x(marked.at)}%` }" />
        <span class="ui-trend__dot" :style="{ left: `${x(marked.at)}%`, bottom: `${height(marked.value)}%` }" />
      </template>
    </div>
    <div class="ui-trend__times" aria-hidden="true">
      <span>{{ ticks.start }}</span><span>{{ ticks.end }}</span>
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-trend {
    display: grid;
    grid-template-columns: 3.5rem minmax(0, 1fr);
    gap: var(--k-space-4) var(--k-space-8);
    padding-block-start: var(--k-space-12);
    color: var(--k-text-muted);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);

    &__scale {
      position: relative;
      text-align: end;
    }

    &__tick {
      position: absolute;
      inset-inline-end: 0;
      transform: translateY(50%);
      white-space: nowrap;
    }

    &__plot {
      position: relative;
      block-size: 96px;
      border-block: var(--k-line) solid var(--k-border);
      touch-action: pan-y;
    }

    &__curve {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      overflow: visible;
    }

    &__line {
      fill: none;
      stroke: var(--k-accent);
      stroke-width: 2px;
      stroke-linecap: round;
      stroke-linejoin: round;

      @media (forced-colors: active) {
        stroke: CanvasText;
      }
    }

    &__area {
      fill: var(--k-accent);
      opacity: 0.1;
    }

    &__gap {
      @include mixins.missing-stretch;
      position: absolute;
      inset-block: 0;
    }

    &__bound {
      position: absolute;
      inset-inline: 0;
      border-block-end: var(--k-line) dashed var(--k-text-secondary);
    }

    &__limit {
      position: absolute;
      inset-inline: 0;
      border-block-end: var(--k-line) solid var(--k-text-secondary);
    }

    &__cursor {
      position: absolute;
      inset-block: 0;
      border-inline-start: var(--k-line) solid var(--k-text-secondary);
      pointer-events: none;
    }

    &__dot {
      position: absolute;
      inline-size: 8px;
      block-size: 8px;
      margin: 0 0 -4px -4px;
      border-radius: var(--k-radius-full);
      background: var(--k-accent);
      box-shadow: 0 0 0 2px var(--k-bg-surface);
      pointer-events: none;

      @media (forced-colors: active) {
        background: CanvasText;
      }
    }

    &__times {
      display: flex;
      grid-column: 2;
      justify-content: space-between;
      gap: var(--k-space-8);
    }
  }
}
</style>
