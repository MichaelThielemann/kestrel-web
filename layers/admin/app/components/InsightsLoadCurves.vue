<script setup lang="ts">
import type { LoadCurve } from '#kestrel-admin/composables/useLoadCurves'
import type { LoadGap } from '#kestrel-admin/utils/insights-load'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ curves: readonly LoadCurve[]; from: number; to: number; gaps: readonly LoadGap[] }>()

const { t } = useT()
const active = ref<number | null>(null)

function readout(curve: LoadCurve): string {
  return (active.value === null ? null : curve.valueAt(active.value)) ?? curve.highest
}
</script>

<template>
  <div class="insights-load-curves">
    <div class="insights-load-curves__grid">
      <section v-for="curve in curves" :key="curve.key" class="insights-load-curves__one">
        <h3 class="insights-load-curves__title">{{ curve.label }}</h3>
        <p class="insights-load-curves__readout">{{ readout(curve) }}</p>
        <KestrelUiTrendLine
          v-model:active="active"
          :label="curve.label"
          :summary="curve.summary"
          :from="from"
          :to="to"
          :top="curve.top"
          :points="curve.points"
          :gaps="gaps"
          :bound="curve.bound"
          :limit="curve.limit"
          :ticks="curve.ticks"
        />
      </section>
    </div>
    <div class="insights-load-curves__key">
      <KestrelUiTrendKey kind="bound">{{ t('insights.load.boundKey') }}</KestrelUiTrendKey>
      <KestrelUiTrendKey v-if="curves.some((curve) => curve.limit)" kind="limit">{{
        t('insights.load.limitKey')
      }}</KestrelUiTrendKey>
      <slot name="gaps" />
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-load-curves {
    container: load-curves / inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-12);
    padding: var(--k-space-12);

    &__grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--k-space-16) var(--k-space-24);

      @container load-curves (min-width: 36rem) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      @container load-curves (min-width: 68rem) {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }

    &__one {
      min-inline-size: 0;
    }

    &__title {
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
    }

    &__readout {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__key {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-4) var(--k-space-16);
    }
  }
}
</style>
