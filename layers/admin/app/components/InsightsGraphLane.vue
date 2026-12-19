<script setup lang="ts">
import { computed } from 'vue'
import { levelText } from '#kestrel-admin/utils/insights-levels'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ level: number }>()
const { t } = useT()

const text = computed(() => levelText(t, props.level))
</script>

<template>
  <div class="insights-graph-lane">
    <div class="insights-graph-lane__head nodrag nopan">
      <h3 class="insights-graph-lane__title">{{ text.title }}</h3>
      <KestrelUiFieldHelp :name="text.title" side="bottom">{{ text.sentence }}</KestrelUiFieldHelp>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-lane {
    inline-size: 100%;
    block-size: 100%;
    border-radius: var(--k-radius-lg);
    background: var(--k-bg-canvas);

    &__head {
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
      padding: var(--k-space-6) var(--k-space-6) 0 var(--k-space-10);
    }

    &__title {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }
  }
}
</style>
