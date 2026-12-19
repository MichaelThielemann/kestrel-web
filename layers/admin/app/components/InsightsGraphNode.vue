<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'
import type { GraphNode } from '#kestrel-admin/utils/insights-graph'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ data: GraphNode; selected: boolean }>()

const { t } = useT()

const TRIGGER_LABEL_KEYS = { http: 'insights.graph.triggerHttp', event: 'insights.graph.triggerEvent', cron: 'insights.graph.triggerCron' } as const

const triggerLabel = computed(() => {
  const trigger = props.data.trigger
  if (!trigger) return ''
  return `${t(TRIGGER_LABEL_KEYS[trigger.kind])} (${trigger.count})`
})
</script>

<template>
  <div class="insights-graph-node" :class="{ 'insights-graph-node--selected': selected, 'insights-graph-node--trigger': data.kind === 'trigger' }">
    <template v-if="data.kind === 'module'">
      <Handle id="contracts-in" type="target" :position="Position.Left" :connectable="false" class="insights-graph-node__handle" :style="{ top: '30%' }" />
      <Handle id="steps-in" type="target" :position="Position.Left" :connectable="false" class="insights-graph-node__handle" :style="{ top: '55%' }" />
      <Handle id="trigger-in" type="target" :position="Position.Left" :connectable="false" class="insights-graph-node__handle" :style="{ top: '80%' }" />
      <Handle id="contracts-out" type="source" :position="Position.Right" :connectable="false" class="insights-graph-node__handle" :style="{ top: '30%' }" />
      <Handle id="steps-out" type="source" :position="Position.Right" :connectable="false" class="insights-graph-node__handle" :style="{ top: '60%' }" />

      <header class="insights-graph-node__head">
        <span class="insights-graph-node__name">{{ data.module?.name }}</span>
        <span v-if="data.module?.version" class="insights-graph-node__version">{{ data.module.version }}</span>
      </header>

      <div class="insights-graph-node__chips">
        <span v-for="c in data.module?.provides" :key="`p-${c}`" class="insights-graph-node__chip insights-graph-node__chip--provides">{{ c }}</span>
        <span v-for="c in data.module?.requires" :key="`r-${c}`" class="insights-graph-node__chip insights-graph-node__chip--requires">{{ c }}</span>
        <span v-for="c in data.module?.optional" :key="`o-${c}`" class="insights-graph-node__chip insights-graph-node__chip--optional">{{ c }}</span>
      </div>

      <footer class="insights-graph-node__meta">
        <span v-if="data.module?.steps.length">{{ t(data.module.steps.length === 1 ? 'insights.graph.steps_one' : 'insights.graph.steps_other', { count: data.module.steps.length }) }}</span>
        <span v-if="data.counts.config">{{ t('insights.graph.config', { count: data.counts.config }) }}</span>
        <KestrelUiTooltip v-if="data.counts.errors" touch>
          <span class="nodrag nopan insights-graph-node__errors" tabindex="0">{{ t(data.counts.errors === 1 ? 'insights.graph.errors_one' : 'insights.graph.errors_other', { count: data.counts.errors }) }}</span>
          <template #content>{{ t('insights.graph.errorsHint') }}</template>
        </KestrelUiTooltip>
        <span v-if="data.module?.eventHook" class="insights-graph-node__badge">{{ t('insights.graph.eventHook') }}</span>
      </footer>
    </template>

    <template v-else>
      <Handle id="trigger-out" type="source" :position="Position.Right" :connectable="false" class="insights-graph-node__handle" />
      <span class="insights-graph-node__trigger-label">{{ triggerLabel }}</span>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-node {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    width: 100%;
    height: 100%;
    padding: var(--k-space-6) var(--k-space-8);
    border: 1px solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    color: var(--k-text);
    box-sizing: border-box;
    overflow: hidden;

    &--trigger {
      align-items: center;
      justify-content: center;
      background: var(--k-bg-subtle);
      border-style: dashed;
    }

    &--selected {
      border-color: var(--k-accent);
      box-shadow: 0 0 0 2px var(--k-accent-tint);
    }

    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: var(--k-focus-offset);
    }

    &__head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--k-space-6);
    }

    &__name {
      font-weight: var(--k-weight-bold);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &__version {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);
    }

    &__chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-4);
    }

    &__chip {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      padding: 0 var(--k-space-4);
      border-radius: var(--k-radius-sm);
      border: 1px solid var(--k-border);
      background: var(--k-bg-subtle);
      color: var(--k-text-secondary);

      &--provides {
        background: var(--k-accent-tint);
        border-color: var(--k-accent);
        color: var(--k-accent);
      }

      &--optional {
        border-style: dashed;
      }
    }

    &__meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-6);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);
      margin-top: auto;
    }

    &__errors {
      text-decoration: underline dotted;
      text-underline-offset: var(--k-space-4);
    }

    &__badge {
      padding: 0 var(--k-space-4);
      border-radius: var(--k-radius-sm);
      background: var(--k-warning);
      color: var(--k-on-warning);
    }

    &__trigger-label {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
    }

    &__handle {
      width: 8px;
      height: 8px;
      background: var(--k-border-strong);
      border: none;
    }
  }
}
</style>
