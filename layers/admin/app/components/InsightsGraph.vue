<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { buildGraph } from '#kestrel-admin/utils/insights-graph'
import { moduleRoute } from '#kestrel-admin/utils/insights-format'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ manifest: InsightsManifest }>()

const { t } = useT()

const InsightsGraphCanvas = defineAsyncComponent(() => import('#kestrel-insights-canvas'))

const isPhone = useIsPhone()

const altOpen = ref(false)

function onAltToggle(event: Event) {
  if (event.target instanceof HTMLDetailsElement) altOpen.value = event.target.open
}

const showContracts = ref(true)
const showPipelines = ref(true)
const showTriggers = ref(true)
const selectedId = ref<string | null>(null)
const canvas = ref<{ fitView: () => void } | null>(null)

const graph = computed(() => buildGraph(props.manifest, {
  contracts: showContracts.value,
  pipelines: showPipelines.value,
  triggers: showTriggers.value,
}))

const selectedNode = computed(() => graph.value.nodes.find((n) => n.id === selectedId.value) ?? null)

function onSelect(id: string | null) {
  selectedId.value = id
}

function fitView() {
  canvas.value?.fitView()
}

const TRIGGER_LABEL_KEYS = { http: 'insights.graph.triggerHttp', event: 'insights.graph.triggerEvent', cron: 'insights.graph.triggerCron' } as const

function nodeLabel(node: { kind: 'module' | 'trigger'; label: string; trigger?: { kind: 'http' | 'event' | 'cron'; count: number } }): string {
  if (node.kind === 'trigger' && node.trigger) return `${t(TRIGGER_LABEL_KEYS[node.trigger.kind])} (${node.trigger.count})`
  return node.label
}

const textAlternative = computed(() =>
  graph.value.nodes.filter((n) => n.kind === 'module').map((node) => ({
    id: node.id,
    label: nodeLabel(node),
    incoming: graph.value.edges.filter((e) => e.target === node.id).map((e) => `${e.label} ← ${nodeLabel(graph.value.nodes.find((n) => n.id === e.source) ?? node)}`),
    outgoing: graph.value.edges.filter((e) => e.source === node.id).map((e) => `${e.label} → ${nodeLabel(graph.value.nodes.find((n) => n.id === e.target) ?? node)}`),
  })),
)
</script>

<template>
  <div class="insights-graph">
    <div class="insights-graph__toolbar">
      <label class="insights-graph__toggle">
        <KestrelUiCheckbox v-model="showContracts" />
        {{ t('insights.graph.toggleContracts') }}
      </label>
      <label class="insights-graph__toggle">
        <KestrelUiCheckbox v-model="showPipelines" />
        {{ t('insights.graph.togglePipelines') }}
      </label>
      <label class="insights-graph__toggle">
        <KestrelUiCheckbox v-model="showTriggers" />
        {{ t('insights.graph.toggleTriggers') }}
      </label>
      <KestrelUiButton v-if="!isPhone" size="sm" icon="layout-grid" @click="fitView">{{ t('insights.graph.fitView') }}</KestrelUiButton>
    </div>

    <div v-if="!isPhone" class="insights-graph__legend">
      <span class="insights-graph__legend-item"><span class="insights-graph__legend-line insights-graph__legend-line--contract" />{{ t('insights.graph.legendContract') }}</span>
      <span class="insights-graph__legend-item"><span class="insights-graph__legend-line insights-graph__legend-line--optional" />{{ t('insights.graph.legendOptional') }}</span>
      <span class="insights-graph__legend-item"><span class="insights-graph__legend-line insights-graph__legend-line--pipeline" />{{ t('insights.graph.legendPipeline') }}</span>
      <span class="insights-graph__legend-item"><span class="insights-graph__legend-line insights-graph__legend-line--trigger" />{{ t('insights.graph.legendTrigger') }}</span>
    </div>

    <div v-if="!isPhone" class="insights-graph__body">
      <ClientOnly>
        <InsightsGraphCanvas ref="canvas" class="insights-graph__canvas" :nodes="graph.nodes" :edges="graph.edges" @select="onSelect" />
        <template #fallback>
          <p class="insights-graph__loading">{{ t('insights.graph.loading') }}</p>
        </template>
      </ClientOnly>

      <aside class="insights-graph__panel" aria-live="polite">
        <template v-if="selectedNode?.module">
          <h3 class="insights-graph__panel-title">{{ selectedNode.module.name }}</h3>
          <p class="insights-graph__panel-version">{{ selectedNode.module.version }}</p>
          <p><strong>{{ t('insights.graph.provides') }}:</strong> {{ selectedNode.module.provides.join(', ') || '—' }}</p>
          <p><strong>{{ t('insights.graph.requires') }}:</strong> {{ selectedNode.module.requires.join(', ') || '—' }}</p>
          <p><strong>{{ t('insights.graph.optional') }}:</strong> {{ selectedNode.module.optional.join(', ') || '—' }}</p>
          <p>{{ t(selectedNode.module.steps.length === 1 ? 'insights.graph.steps_one' : 'insights.graph.steps_other', { count: selectedNode.module.steps.length }) }}</p>
          <KestrelUiButton size="sm" :to="moduleRoute(selectedNode.module.name)">{{ t('insights.graph.openModule') }}</KestrelUiButton>
        </template>
        <template v-else-if="selectedNode?.trigger">
          <h3 class="insights-graph__panel-title">{{ nodeLabel(selectedNode) }}</h3>
        </template>
        <KestrelUiEmptyState v-else icon="info" :title="t('insights.graph.selectHint')" />
      </aside>
    </div>

    <section class="insights-graph__alt insights-graph__alt--phone" :aria-label="t('insights.graph.textAlternative')">
      <KestrelUiAlert variant="info">{{ t('insights.graph.phoneHint') }}</KestrelUiAlert>
      <KestrelInsightsGraphTextAlternative :modules="textAlternative" />
    </section>

    <details v-if="!isPhone" class="insights-graph__alt insights-graph__alt--desktop" @toggle="onAltToggle">
      <summary class="insights-graph__alt-toggle">
        <KestrelUiIcon :name="altOpen ? 'chevron-down' : 'chevron-right'" :size="16" />
        {{ t('insights.graph.textAlternative') }}
      </summary>
      <KestrelInsightsGraphTextAlternative :modules="textAlternative" />
    </details>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;
$bp-phone: 640px;

#{$root} {
  .insights-graph {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    gap: var(--k-space-6);

    &__toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-8);
    }

    &__toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text);
    }

    &__legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-8);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);
    }

    &__legend-item {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
    }

    &__legend-line {
      display: inline-block;
      width: 1.5rem;
      height: 0;
      border-top: 2px solid var(--k-border-strong);

      &--optional {
        border-top-style: dashed;
      }

      &--pipeline {
        border-top-color: var(--k-accent);
        border-top-width: 3px;
      }

      &--trigger {
        border-top-color: var(--k-warning-icon);
        border-top-style: dotted;
      }
    }

    &__body {
      display: flex;
      flex: 1;
      min-height: 0;
      gap: var(--k-space-8);
    }

    &__canvas {
      flex: 1;
      min-width: 0;
      min-height: 20rem;
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-lg);
    }

    &__loading {
      padding: var(--k-space-10);
      color: var(--k-text-secondary);
    }

    &__panel {
      width: 18rem;
      flex-shrink: 0;
      overflow-y: auto;
      padding: var(--k-space-8);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-lg);
      background: var(--k-bg-surface);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__panel-title {
      font-weight: var(--k-weight-bold);
      margin: 0;
    }

    &__panel-version {
      color: var(--k-text-secondary);
      margin: 0 0 var(--k-space-6);
    }

    &__alt {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }

    &__alt--desktop {
      flex: 0 1 auto;
      max-height: 40%;
      overflow-y: auto;
    }

    &__alt-toggle {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      min-height: 1.75rem;
      list-style: none;
      color: var(--k-text);
      font-weight: var(--k-weight-medium);
      cursor: pointer;
      border-radius: var(--k-radius-sm);

      &::-webkit-details-marker {
        display: none;
      }

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
    }

    &__alt--phone {
      display: none;
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      flex-direction: column;
      gap: var(--k-space-6);
    }
  }

  @media (max-width: $bp-phone) {
    .insights-graph__body {
      display: none;
    }

    .insights-graph__alt--phone {
      display: flex;
    }
  }
}
</style>
