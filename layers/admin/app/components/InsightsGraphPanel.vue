<script setup lang="ts">
import { computed } from 'vue'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import type { GraphEdge, GraphNode } from '#kestrel-admin/utils/insights-graph'
import { moduleRelations } from '#kestrel-admin/utils/insights-graph'
import { levelText } from '#kestrel-admin/utils/insights-levels'
import { moduleRoute } from '#kestrel-admin/utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ manifest: InsightsManifest; node: GraphNode | null; edges: GraphEdge[]; label: (node: GraphNode) => string }>()
const emit = defineEmits<{ select: [id: string] }>()

const { t } = useT()

const module = computed(() => props.node?.module ?? null)
const relations = computed(() => (module.value ? moduleRelations(props.manifest, module.value.name) : null))
const configState = computed(() => {
  const count = props.node?.counts.notOk ?? 0
  if (count > 0) return { variant: 'danger', text: t(count === 1 ? 'insights.graph.panel.configMissing_one' : 'insights.graph.panel.configMissing_other', { count }) } as const
  return props.node?.counts.config ? { variant: 'success', text: t('insights.graph.panel.configOk') } as const : { variant: 'muted', text: t('insights.graph.panel.noConfig') } as const
})
const linkGroups = computed(() => (relations.value ? [{ key: 'uses', names: relations.value.uses }, { key: 'usedBy', names: relations.value.usedBy }] : []))
const sends = computed(() => relations.value?.sends ?? [])
const receives = computed(() => relations.value?.receives ?? [])
const targets = computed(() => (props.node ? props.edges.filter((e) => e.source === props.node?.id).map((e) => e.target) : []))
const contracts = computed(() => (module.value
  ? [
      ['provides', module.value.provides],
      ['requires', module.value.requires],
      ['optional', module.value.optional],
    ] as const
  : []))
const level = computed(() => (props.node ? levelText(t, props.node.level).title : ''))
const configLink = computed(() => (module.value ? `/admin/insights?tab=config&module=${encodeURIComponent(module.value.name)}` : undefined))
</script>

<template>
  <aside class="insights-graph-panel" :aria-label="t('insights.graph.panel.label')">
    <template v-if="module && relations">
      <header class="insights-graph-panel__head">
        <h3 class="insights-graph-panel__title">{{ module.name }}</h3>
        <KestrelUiBadge :variant="configState.variant">{{ configState.text }}</KestrelUiBadge>
      </header>
      <p class="insights-graph-panel__meta">{{ level }}<template v-if="module.version"> · {{ module.version }}</template><template v-if="module.eventHook"> · {{ t('insights.graph.eventHook') }}</template></p>

      <section v-for="group in linkGroups" :key="group.key" class="insights-graph-panel__section">
        <h4 class="insights-graph-panel__heading">{{ t(`insights.graph.panel.${group.key}`) }}<span class="insights-graph-panel__count">{{ group.names.length }}</span></h4>
        <ul v-if="group.names.length" class="insights-graph-panel__links">
          <li v-for="name in group.names" :key="name">
            <KestrelUiButton variant="ghost" size="sm" class="insights-graph-panel__link" @click="emit('select', name)">
              <span>{{ name }}</span>
              <KestrelUiIcon name="chevron-right" :size="14" />
            </KestrelUiButton>
          </li>
        </ul>
        <p v-else class="insights-graph-panel__none">{{ t('insights.graph.panel.none') }}</p>
      </section>

      <section class="insights-graph-panel__section">
        <h4 class="insights-graph-panel__heading">{{ t('insights.graph.panel.sends') }}<span class="insights-graph-panel__count">{{ sends.length }}</span></h4>
        <ul v-if="sends.length" class="insights-graph-panel__events">
          <li v-for="item in sends" :key="`${item.event}:${item.pipeline ?? ''}`"><KestrelUiCode plain class="insights-graph-panel__chip">{{ item.event }}</KestrelUiCode> <template v-if="item.pipeline">{{ t('insights.graph.panel.sentBy', { pipeline: item.pipeline }) }}</template></li>
        </ul>
        <p v-else class="insights-graph-panel__none">{{ t('insights.graph.panel.none') }}</p>
      </section>

      <section class="insights-graph-panel__section">
        <h4 class="insights-graph-panel__heading">{{ t('insights.graph.panel.receives') }}<span class="insights-graph-panel__count">{{ receives.length }}</span></h4>
        <ul v-if="receives.length" class="insights-graph-panel__events">
          <li v-for="item in receives" :key="`${item.event}:${item.pipeline}`"><KestrelUiCode plain class="insights-graph-panel__chip">{{ item.event }}</KestrelUiCode> {{ t('insights.graph.panel.startsPipeline', { pipeline: item.pipeline }) }}</li>
        </ul>
        <p v-else class="insights-graph-panel__none">{{ t('insights.graph.panel.none') }}</p>
      </section>

      <section class="insights-graph-panel__section">
        <h4 class="insights-graph-panel__heading">{{ t('insights.graph.panel.contracts') }}</h4>
        <dl class="insights-graph-panel__facts">
          <template v-for="[key, names] in contracts" :key="key">
            <dt>{{ t(`insights.graph.${key}`) }}</dt>
            <dd>{{ names.join(', ') || '—' }}</dd>
          </template>
        </dl>
      </section>

      <p class="insights-graph-panel__counts">
        <span>{{ t(module.steps.length === 1 ? 'insights.graph.steps_one' : 'insights.graph.steps_other', { count: module.steps.length }) }}</span>
        <span>{{ t(node?.counts.config === 1 ? 'insights.graph.config_one' : 'insights.graph.config_other', { count: node?.counts.config ?? 0 }) }}</span>
        <span class="insights-graph-panel__errors">
          {{ t(node?.counts.errors === 1 ? 'insights.graph.errors_one' : 'insights.graph.errors_other', { count: node?.counts.errors ?? 0 }) }}
          <KestrelUiFieldHelp :name="t('insights.graph.errorsName')" side="top">{{ t('insights.graph.errorsHint') }}</KestrelUiFieldHelp>
        </span>
      </p>

      <div class="insights-graph-panel__actions">
        <KestrelUiButton size="sm" :to="moduleRoute(module.name)">{{ t('insights.graph.openModule') }}</KestrelUiButton>
        <KestrelUiButton v-if="node?.counts.config" size="sm" :to="configLink">{{ t('insights.graph.panel.openConfig') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="node?.trigger">
      <header class="insights-graph-panel__head">
        <h3 class="insights-graph-panel__title">{{ label(node) }}</h3>
      </header>
      <section class="insights-graph-panel__section">
        <h4 class="insights-graph-panel__heading">{{ t('insights.graph.panel.starts') }}<span class="insights-graph-panel__count">{{ targets.length }}</span></h4>
        <ul class="insights-graph-panel__links">
          <li v-for="name in targets" :key="name">
            <KestrelUiButton variant="ghost" size="sm" class="insights-graph-panel__link" @click="emit('select', name)">
              <span>{{ name }}</span>
              <KestrelUiIcon name="chevron-right" :size="14" />
            </KestrelUiButton>
          </li>
        </ul>
      </section>
    </template>

    <KestrelUiEmptyState v-else icon="info" :title="t('insights.graph.selectHint')" />
  </aside>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-panel {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: var(--k-space-8);
    inline-size: 20rem;
    max-inline-size: 100%;
    overflow-y: auto;
    padding: var(--k-space-10);
    border-inline-start: var(--k-line) solid var(--k-border);
    background: var(--k-bg-surface);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: var(--k-space-6);
    }

    &__title {
      margin: 0;
      min-inline-size: 0;
      overflow-wrap: anywhere;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
    }

    &__meta,
    &__none {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__section {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
    }

    &__heading {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin: 0;
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
    }

    &__count {
      font-variant-numeric: tabular-nums;
    }

    &__links {
      display: flex;
      flex-direction: column;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    &__link {
      @include mixins.focus-ring;

      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-6);
      inline-size: 100%;
      min-block-size: var(--k-h-target-min);
      padding: 0 var(--k-space-4);
      border: 0;
      border-radius: var(--k-radius-sm);
      background: transparent;
      color: var(--k-text);
      font: inherit;
      text-align: start;
      overflow-wrap: anywhere;
      cursor: pointer;

      @include mixins.hover {
        background: var(--k-bg-subtle);
      }
    }

    &__events {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-wrap: anywhere;
    }

    &__chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-4);
      margin: 0;
    }

    &__chip {
      padding: 0 var(--k-space-6);
      border-radius: var(--k-radius-sm);
      background: var(--k-warning-tint);
      color: var(--k-warning-text);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      overflow-wrap: anywhere;
    }

    &__facts {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: var(--k-space-2) var(--k-space-8);
      margin: 0;

      dt {
        color: var(--k-text-secondary);
      }

      dd {
        margin: 0;
        font-family: var(--k-font-mono);
        font-size: var(--k-text-sm);
        line-height: var(--k-leading-sm);
        overflow-wrap: anywhere;
      }
    }

    &__counts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-2) var(--k-space-8);
      margin: 0;
      color: var(--k-text-secondary);
    }

    &__errors {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-2);
    }

    &__actions {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }
  }
}
</style>
