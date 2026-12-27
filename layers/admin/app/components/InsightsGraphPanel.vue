<script setup lang="ts">
import { computed } from 'vue'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import type { GraphEdge, GraphNode } from '#kestrel-admin/utils/insights-graph'
import { moduleRelations } from '#kestrel-admin/utils/insights-graph'
import { levelText } from '#kestrel-admin/utils/insights-levels'
import { moduleRoute } from '#kestrel-admin/utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  manifest: InsightsManifest
  node: GraphNode | null
  edges: GraphEdge[]
  label: (node: GraphNode) => string
}>()
const emit = defineEmits<{ select: [id: string] }>()

const { t } = useT()

const module = computed(() => props.node?.module ?? null)
const relations = computed(() => (module.value ? moduleRelations(props.manifest, module.value.name) : null))
const configState = computed(() => {
  const count = props.node?.counts.notOk ?? 0
  if (count > 0)
    return {
      variant: 'danger',
      text: t(count === 1 ? 'insights.graph.panel.configMissing_one' : 'insights.graph.panel.configMissing_other', {
        count,
      }),
    } as const
  return props.node?.counts.config
    ? ({ variant: 'success', text: t('insights.graph.panel.configOk') } as const)
    : ({ variant: 'muted', text: t('insights.graph.panel.noConfig') } as const)
})
const linkGroups = computed(() =>
  relations.value
    ? [
        { key: 'uses', names: relations.value.uses },
        { key: 'usedBy', names: relations.value.usedBy },
      ]
    : [],
)
const sends = computed(() => relations.value?.sends ?? [])
const receives = computed(() => relations.value?.receives ?? [])
const targets = computed(() =>
  props.node ? props.edges.filter((e) => e.source === props.node?.id).map((e) => e.target) : [],
)
const contracts = computed(() =>
  module.value
    ? ([
        ['provides', module.value.provides],
        ['requires', module.value.requires],
        ['optional', module.value.optional],
      ] as const)
    : [],
)
const level = computed(() => (props.node ? levelText(t, props.node.level).title : ''))
const configLink = computed(() =>
  module.value ? `/admin/insights?tab=config&module=${encodeURIComponent(module.value.name)}` : undefined,
)
</script>

<template>
  <aside class="insights-graph-panel" :aria-label="t('insights.graph.panel.label')">
    <KestrelUiPanel v-if="module && relations" :title="module.name">
      <template #status
        ><KestrelUiBadge :variant="configState.variant">{{ configState.text }}</KestrelUiBadge></template
      >
      <p class="insights-graph-panel__meta">
        <KestrelUiDotList>
          <span>{{ level }}</span>
          <span v-if="module.version">{{ module.version }}</span>
          <span v-if="module.eventHook">{{ t('insights.graph.eventHook') }}</span>
        </KestrelUiDotList>
      </p>

      <section v-for="group in linkGroups" :key="group.key" class="insights-graph-panel__section">
        <div class="insights-graph-panel__heading">
          <h3>{{ t(`insights.graph.panel.${group.key}`) }}</h3>
          <span class="insights-graph-panel__count">{{ group.names.length }}</span>
        </div>
        <ul v-if="group.names.length" class="insights-graph-panel__links">
          <li v-for="name in group.names" :key="name">
            <KestrelUiButton variant="ghost" class="insights-graph-panel__link" @click="emit('select', name)">
              <span>{{ name }}</span>
              <KestrelUiIcon name="chevron-right" :size="16" />
            </KestrelUiButton>
          </li>
        </ul>
        <KestrelUiEmptyText v-else size="sm" class="insights-graph-panel__none">{{
          t('insights.graph.panel.none')
        }}</KestrelUiEmptyText>
      </section>

      <section class="insights-graph-panel__section">
        <div class="insights-graph-panel__heading">
          <h3>{{ t('insights.graph.panel.sends') }}</h3>
          <span class="insights-graph-panel__count">{{ sends.length }}</span>
        </div>
        <ul v-if="sends.length" class="insights-graph-panel__events">
          <li v-for="item in sends" :key="`${item.event}:${item.pipeline ?? ''}`">
            <KestrelUiCode plain class="insights-graph-panel__chip">{{ item.event }}</KestrelUiCode>{{ ' '
            }}<template v-if="item.pipeline">{{
              t('insights.graph.panel.sentBy', { pipeline: item.pipeline })
            }}</template>
          </li>
        </ul>
        <KestrelUiEmptyText v-else size="sm" class="insights-graph-panel__none">{{
          t('insights.graph.panel.none')
        }}</KestrelUiEmptyText>
      </section>

      <section class="insights-graph-panel__section">
        <div class="insights-graph-panel__heading">
          <h3>{{ t('insights.graph.panel.receives') }}</h3>
          <span class="insights-graph-panel__count">{{ receives.length }}</span>
        </div>
        <ul v-if="receives.length" class="insights-graph-panel__events">
          <li v-for="item in receives" :key="`${item.event}:${item.pipeline}`">
            <KestrelUiCode plain class="insights-graph-panel__chip">{{ item.event }}</KestrelUiCode>
            {{ t('insights.graph.panel.startsPipeline', { pipeline: item.pipeline }) }}
          </li>
        </ul>
        <KestrelUiEmptyText v-else size="sm" class="insights-graph-panel__none">{{
          t('insights.graph.panel.none')
        }}</KestrelUiEmptyText>
      </section>

      <section class="insights-graph-panel__section">
        <div class="insights-graph-panel__heading">
          <h3>{{ t('insights.graph.panel.contracts') }}</h3>
        </div>
        <KestrelUiFactList labels="secondary" class="insights-graph-panel__facts">
          <template v-for="[key, names] in contracts" :key="key">
            <dt>{{ t(`insights.graph.${key}`) }}</dt>
            <dd>
              <div class="insights-chips"><KestrelInsightsContractChips :kind="key" :names="names" /></div>
            </dd>
          </template>
        </KestrelUiFactList>
      </section>

      <p class="insights-graph-panel__counts">
        <KestrelUiDotList>
          <span>{{
            t(module.steps.length === 1 ? 'insights.graph.steps_one' : 'insights.graph.steps_other', {
              count: module.steps.length,
            })
          }}</span>
          <span>{{
            t(node?.counts.config === 1 ? 'insights.graph.config_one' : 'insights.graph.config_other', {
              count: node?.counts.config ?? 0,
            })
          }}</span>
          <span class="insights-graph-panel__errors ui-help-pair">
            {{
              t(node?.counts.errors === 1 ? 'insights.graph.errors_one' : 'insights.graph.errors_other', {
                count: node?.counts.errors ?? 0,
              })
            }}
            <KestrelUiFieldHelp :name="t('insights.graph.errorsName')" side="top">{{
              t('insights.graph.errorsHint')
            }}</KestrelUiFieldHelp>
          </span>
        </KestrelUiDotList>
      </p>

      <div class="insights-graph-panel__actions">
        <KestrelUiButton size="sm" :to="moduleRoute(module.name)">{{ t('insights.graph.openModule') }}</KestrelUiButton>
        <KestrelUiButton v-if="node?.counts.config" size="sm" :to="configLink">{{
          t('insights.graph.panel.openConfig')
        }}</KestrelUiButton>
      </div>
    </KestrelUiPanel>

    <KestrelUiPanel v-else-if="node?.trigger" :title="label(node)">
      <section class="insights-graph-panel__section">
        <div class="insights-graph-panel__heading">
          <h3>{{ t('insights.graph.panel.starts') }}</h3>
          <span class="insights-graph-panel__count">{{ targets.length }}</span>
        </div>
        <ul class="insights-graph-panel__links">
          <li v-for="name in targets" :key="name">
            <KestrelUiButton variant="ghost" class="insights-graph-panel__link" @click="emit('select', name)">
              <span>{{ name }}</span>
              <KestrelUiIcon name="chevron-right" :size="16" />
            </KestrelUiButton>
          </li>
        </ul>
      </section>
    </KestrelUiPanel>

    <KestrelUiEmptyState v-else icon="info" :title="t('insights.graph.selectHint')" />
  </aside>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-panel {
    display: flex;
    flex: none;
    flex-direction: column;
    inline-size: 18rem;
    max-inline-size: 100%;
    overflow-y: auto;
    border-inline-start: var(--k-line) solid var(--k-border);
    background: var(--k-bg-surface);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    > .ui-panel {
      border-block-end: 0;

      > .ui-panel__body {
        gap: var(--k-space-10);
      }
    }

    > .ui-empty {
      margin: var(--k-space-8) var(--k-space-12);
    }

    &__meta {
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
      align-items: center;
      justify-content: space-between;
      min-block-size: var(--k-h-target-min);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      > h3 {
        margin: 0;
        color: var(--k-text-secondary);
        font: inherit;
        font-weight: var(--k-weight-semibold);
      }
    }

    &__count {
      color: var(--k-text-muted);
      font-variant-numeric: tabular-nums;
    }

    &__none {
      padding-block: var(--k-space-4);
    }

    &__links {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      margin: 0 calc(-1 * var(--k-space-8));
      padding: 0;
      list-style: none;
    }

    &__links > li > .insights-graph-panel__link {
      inline-size: 100%;
      padding-inline: calc(var(--k-space-8) - var(--k-line));

      > .ui-button__label {
        display: flex;
        flex: 1 1 auto;
        align-items: center;
        justify-content: space-between;
        gap: var(--k-space-6);
        min-inline-size: 0;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;
      }

      .ui-icon {
        color: var(--k-text-muted);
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

    &__facts .insights-chips {
      padding-block: var(--k-line);
    }

    &__counts {
      margin: 0;
      color: var(--k-text-secondary);
    }

    &__actions {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }
  }
}
</style>
