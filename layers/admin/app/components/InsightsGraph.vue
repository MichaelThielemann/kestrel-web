<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { buildGraph } from '#kestrel-admin/utils/insights-graph'
import type { GraphConnection } from '#kestrel-admin/utils/insights-connections'
import { useKestrelFocusTrap } from '#kestrel-admin/composables/useKestrelFocusTrap'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ manifest: InsightsManifest }>()

const { t } = useT()

const InsightsGraphCanvas = defineAsyncComponent(() => import('#kestrel-insights-canvas'))

const isPhone = useIsPhone()

const view = ref<'graph' | 'list'>('graph')
const connections = ref<GraphConnection[]>(['contracts'])
const search = ref('')
const selectedId = ref<string | null>(null)
const fullscreen = ref(false)
const root = ref<HTMLElement | null>(null)
useKestrelFocusTrap(root, fullscreen)
const canvas = ref<{ fitView: () => void, zoomIn: () => void, zoomOut: () => void, focusNode: (id: string) => void, zoom?: number } | null>(null)

const graph = computed(() => buildGraph(props.manifest, {
  contracts: connections.value.includes('contracts'),
  events: connections.value.includes('events'),
  pipelines: connections.value.includes('pipelines'),
  triggers: connections.value.includes('triggers'),
}))

const selectedNode = computed(() => graph.value.nodes.find((n) => n.id === selectedId.value) ?? null)

const TRIGGER_LABEL_KEYS = { http: 'insights.graph.triggerHttp', event: 'insights.graph.triggerEvent', cron: 'insights.graph.triggerCron' } as const

function nodeLabel(node: { kind: 'module' | 'trigger'; label: string; trigger?: { kind: 'http' | 'event' | 'cron'; count: number } }): string {
  if (node.kind === 'trigger' && node.trigger) return `${t(TRIGGER_LABEL_KEYS[node.trigger.kind])} (${node.trigger.count})`
  return node.label
}

const matchIds = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (query === '') return null
  return new Set(graph.value.nodes.filter((n) => n.kind === 'module' && n.label.toLowerCase().includes(query)).map((n) => n.id))
})

function submitSearch() {
  const first = graph.value.nodes.find((n) => matchIds.value?.has(n.id))
  if (first === undefined) return
  selectedId.value = first.id
  canvas.value?.focusNode(first.id)
}

function select(id: string | null) {
  selectedId.value = id
}

function onEscape(event: KeyboardEvent) {
  if (fullscreen.value && !event.defaultPrevented) fullscreen.value = false
}

const selectedAnnouncement = computed(() => (selectedNode.value ? t('insights.graph.selected', { name: nodeLabel(selectedNode.value) }) : ''))

function selectAndShow(id: string) {
  selectedId.value = id
  canvas.value?.focusNode(id)
}

watch(graph, (next) => {
  if (selectedId.value !== null && !next.nodes.some((n) => n.id === selectedId.value)) selectedId.value = null
})

const textAlternative = computed(() =>
  graph.value.nodes.filter((n) => n.kind === 'module' && (matchIds.value === null || matchIds.value.has(n.id))).map((node) => ({
    id: node.id,
    label: nodeLabel(node),
    level: node.level,
    incoming: graph.value.edges.filter((e) => e.target === node.id).map((e) => `${e.label} ← ${nodeLabel(graph.value.nodes.find((n) => n.id === e.source) ?? node)}`),
    outgoing: graph.value.edges.filter((e) => e.source === node.id).map((e) => `${e.label} → ${nodeLabel(graph.value.nodes.find((n) => n.id === e.target) ?? node)}`),
  })),
)

const LEGEND = [
  { kind: 'contract', key: 'insights.graph.legendContract' },
  { kind: 'optional', key: 'insights.graph.legendOptional' },
  { kind: 'event', key: 'insights.graph.legendEvent' },
  { kind: 'pipeline', key: 'insights.graph.legendPipeline' },
  { kind: 'trigger', key: 'insights.graph.legendTrigger' },
] as const

const listShown = computed(() => view.value === 'list')
</script>

<template>
  <div
    ref="root"
    class="insights-graph"
    :class="{ 'insights-graph--full': fullscreen }"
    :role="fullscreen ? 'dialog' : undefined"
    :aria-modal="fullscreen ? 'true' : undefined"
    :aria-label="fullscreen ? t('insights.graph.fullscreenLabel') : undefined"
    @keydown.esc="onEscape"
  >
    <KestrelInsightsGraphToolbar
      v-model:search="search"
      v-model:connections="connections"
      v-model:view="view"
      :matches="matchIds ? matchIds.size : null"
      :zoom="canvas?.zoom ?? null"
      :fullscreen="fullscreen"
      :list-only="isPhone"
      @zoom-in="canvas?.zoomIn()"
      @zoom-out="canvas?.zoomOut()"
      @fit="canvas?.fitView()"
      @fullscreen="fullscreen = !fullscreen"
      @submit="submitSearch"
    />

    <p class="insights-graph__sr" role="status">{{ selectedAnnouncement }}</p>

    <div v-if="!isPhone && view === 'graph'" class="insights-graph__body">
      <div class="insights-graph__stage">
        <div class="insights-graph__canvas-wrap">
          <KestrelUiEmptyState v-if="graph.nodes.length === 0" icon="graph" :title="t('insights.graph.empty')" :description="t('insights.graph.emptyHint')" />
          <ClientOnly v-else>
            <InsightsGraphCanvas ref="canvas" class="insights-graph__canvas" :nodes="graph.nodes" :edges="graph.edges" :selected-id="selectedId" :dimmed="matchIds" @select="select" />
            <template #fallback>
              <p class="insights-graph__loading">{{ t('insights.graph.loading') }}</p>
            </template>
          </ClientOnly>
        </div>
        <ul class="insights-graph__legend" :aria-label="t('insights.graph.legend')">
          <li v-for="item in LEGEND" :key="item.kind" class="insights-graph__legend-item"><span class="insights-graph__legend-line" :class="`insights-graph__legend-line--${item.kind}`" />{{ t(item.key) }}</li>
        </ul>
      </div>
      <KestrelInsightsGraphPanel :manifest="manifest" :node="selectedNode" :edges="graph.edges" :label="nodeLabel" @select="selectAndShow" />
    </div>

    <section class="insights-graph__alt" :class="{ 'insights-graph__alt--shown': listShown }" :aria-label="t('insights.graph.textAlternative')">
      <KestrelUiAlert class="insights-graph__phone-hint" variant="info">{{ t('insights.graph.phoneHint') }}</KestrelUiAlert>
      <KestrelInsightsGraphTextAlternative :modules="textAlternative" />
    </section>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;
$bp-phone: 640px;

#{$root} {
  .insights-graph {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    background: var(--k-bg-surface);

    &--full {
      position: fixed;
      inset: 0;
      z-index: var(--k-z-overlay);
      height: auto;
    }

    &__body {
      display: flex;
      flex: 1;
      min-height: 0;
    }

    &__stage {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-width: 0;
      min-height: 20rem;
    }

    &__canvas-wrap {
      position: relative;
      flex: 1;
      min-height: 0;
    }

    &__canvas {
      position: absolute;
      inset: 0;
    }

    &__sr {
      @include mixins.sr-only;
    }

    &__loading {
      padding: var(--k-space-10);
      color: var(--k-text-secondary);
    }

    &__unavailable {
      padding: var(--k-space-10);
      color: var(--k-text-secondary);
    }

    &__legend {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      gap: var(--k-space-2) var(--k-space-8);
      margin: 0;
      padding: var(--k-space-4) var(--k-space-8);
      border-block-start: var(--k-line) solid var(--k-border);
      background: var(--k-bg-surface);
      list-style: none;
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

      &--event {
        border-top-color: var(--k-info);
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

    &__alt {
      display: none;
      flex: 1;
      flex-direction: column;
      gap: var(--k-space-6);
      min-height: 0;
      overflow-y: auto;
      padding: var(--k-space-10);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);

      &--shown {
        display: flex;
      }
    }

    &__phone-hint {
      display: none;
    }
  }

  @media (max-width: $bp-phone) {
    .insights-graph__body {
      display: none;
    }

    .insights-graph__alt {
      display: flex;
    }

    .insights-graph__phone-hint {
      display: block;
    }

    .insights-graph--full {
      position: static;
    }
  }
}
</style>
