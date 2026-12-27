<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'
import { computed } from 'vue'
import type { GraphNode } from '#kestrel-admin/utils/insights-graph'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ data: GraphNode & { dim?: boolean }; selected: boolean }>()

const { t } = useT()

const TRIGGER_LABEL_KEYS = {
  http: 'insights.graph.triggerHttp',
  event: 'insights.graph.triggerEvent',
  cron: 'insights.graph.triggerCron',
} as const

const label = computed(() => {
  const trigger = props.data.trigger
  return trigger ? `${t(TRIGGER_LABEL_KEYS[trigger.kind])} (${trigger.count})` : props.data.label
})
const missing = computed(() =>
  t(
    props.data.counts.notOk === 1
      ? 'insights.graph.panel.configMissing_one'
      : 'insights.graph.panel.configMissing_other',
    { count: props.data.counts.notOk },
  ),
)
</script>

<template>
  <div
    class="insights-graph-node"
    :class="{
      'insights-graph-node--selected': selected,
      'insights-graph-node--trigger': data.kind === 'trigger',
      'insights-graph-node--dim': data.dim,
    }"
  >
    <Handle
      id="contracts-in"
      :style="{ top: '32%' }"
      type="target"
      :position="Position.Left"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="steps-in"
      :style="{ top: '68%' }"
      type="target"
      :position="Position.Left"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="trigger-in"
      :style="{ top: '50%' }"
      type="target"
      :position="Position.Left"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="events-in"
      :style="{ top: '50%' }"
      type="target"
      :position="Position.Left"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="contracts-out"
      :style="{ top: '32%' }"
      type="source"
      :position="Position.Right"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="steps-out"
      :style="{ top: '68%' }"
      type="source"
      :position="Position.Right"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="events-out"
      :style="{ top: '50%' }"
      type="source"
      :position="Position.Right"
      :connectable="false"
      class="insights-graph-node__handle"
    />
    <Handle
      id="trigger-out"
      :style="{ top: '50%' }"
      type="source"
      :position="Position.Right"
      :connectable="false"
      class="insights-graph-node__handle"
    />

    <KestrelUiClipped class="insights-graph-node__name" :focusable="false" :text="label" />
    <span v-if="data.counts.notOk > 0" class="insights-graph-node__missing">
      <KestrelUiIcon name="triangle-alert" :size="14" />
      <span aria-hidden="true">{{ data.counts.notOk }}</span>
      <span class="insights-graph-node__sr">{{ missing }}</span>
    </span>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-node {
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    inline-size: 100%;
    block-size: 100%;
    padding: 0 var(--k-space-10);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-lg);
    background: var(--k-bg-surface);
    color: var(--k-text);
    box-sizing: border-box;
    overflow: hidden;
    cursor: pointer;

    &--trigger {
      justify-content: center;
      background: var(--k-bg-subtle);
      border-style: dashed;
    }

    &--selected {
      border-color: var(--k-accent);
      box-shadow: inset 0 0 0 var(--k-line) var(--k-accent);
      background: var(--k-accent-tint);
      color: var(--k-accent);
    }

    &--dim {
      border-color: var(--k-border);
      color: var(--k-text-muted);
    }

    &__name {
      flex: 1 1 auto;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
    }

    &--selected .insights-graph-node__name {
      font-weight: var(--k-weight-semibold);
    }

    &--trigger .insights-graph-node__name {
      flex: 0 1 auto;
      text-align: center;
    }

    &__missing {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: var(--k-space-2);
      color: var(--k-danger-text);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      font-variant-numeric: tabular-nums;
    }

    &__sr {
      @include mixins.sr-only;
    }
  }
}
</style>
