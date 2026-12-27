<script setup lang="ts">
import { computed } from 'vue'
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import { ALL_CONNECTIONS, CONNECTION_DASHES, type GraphConnection } from '#kestrel-admin/utils/insights-connections'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ matches: number | null; zoom: number | null; fullscreen: boolean; listOnly: boolean }>()
const emit = defineEmits<{ zoomIn: []; zoomOut: []; fit: []; fullscreen: []; submit: [] }>()

const search = defineModel<string>('search', { required: true })
const connections = defineModel<GraphConnection[]>('connections', { required: true })
const view = defineModel<'graph' | 'list'>('view', { required: true })

const { t } = useT()

const connectionOptions = computed(() =>
  ALL_CONNECTIONS.map((value) => ({ value, label: t(`insights.graph.show.${value}`) })),
)
const LINE_DASHES: Record<GraphConnection, string | undefined> = {
  contracts: CONNECTION_DASHES.contract,
  events: CONNECTION_DASHES.event,
  pipelines: CONNECTION_DASHES.pipeline,
  triggers: CONNECTION_DASHES.trigger,
}
const viewOptions = computed(() => [
  { value: 'graph', label: t('insights.graph.viewGraph'), icon: 'graph' as const },
  { value: 'list', label: t('insights.graph.viewList'), icon: 'list' as const },
])

const found = computed(() => {
  if (props.matches === null) return ''
  if (props.matches === 0) return t('insights.graph.noMatch')
  return t(props.matches === 1 ? 'insights.graph.matches_one' : 'insights.graph.matches_other', {
    count: props.matches,
  })
})

function setConnections(value: unknown) {
  connections.value = Array.isArray(value)
    ? connectionOptions.value.map((o) => o.value).filter((v) => value.includes(v))
    : []
}

function setView(value: unknown) {
  if (value === 'graph' || value === 'list') view.value = value
}
</script>

<template>
  <div class="insights-graph-toolbar">
    <div class="insights-graph-toolbar__search">
      <KestrelUiTextInput
        v-model="search"
        type="search"
        icon="search"
        slim
        :placeholder="t('insights.graph.searchPlaceholder')"
        :aria-label="t('insights.graph.searchLabel')"
        @keydown.enter.prevent="emit('submit')"
      />
      <p class="insights-graph-toolbar__found" role="status">{{ found }}</p>
    </div>
    <div class="insights-graph-toolbar__segment ui-help-pair">
      <ToggleGroupRoot
        type="multiple"
        class="ui-btngroup"
        :model-value="connections"
        :aria-label="t('insights.graph.show.label')"
        @update:model-value="setConnections"
      >
        <ToggleGroupItem v-for="o in connectionOptions" :key="o.value" :value="o.value" class="ui-btngroup__item">
          <svg
            class="insights-graph-toolbar__line"
            :data-kind="o.value"
            width="24"
            height="8"
            viewBox="0 0 24 8"
            aria-hidden="true"
          >
            <path d="M1 4H23" :stroke-dasharray="LINE_DASHES[o.value]" />
          </svg>
          {{ o.label }}
        </ToggleGroupItem>
      </ToggleGroupRoot>
      <KestrelUiFieldHelp :name="t('insights.tabs.graph')">{{ t('insights.graph.help') }}</KestrelUiFieldHelp>
    </div>
    <span class="insights-graph-toolbar__spacer" />
    <KestrelUiButtonGroup
      v-if="!listOnly"
      :model-value="view"
      :options="viewOptions"
      :aria-label="t('insights.graph.view')"
      @update:model-value="setView"
    />
    <div
      v-if="!listOnly && view === 'graph' && zoom !== null"
      class="insights-graph-toolbar__zoom"
      role="group"
      :aria-label="t('insights.graph.zoom')"
    >
      <KestrelUiButton
        variant="icon"
        size="sm"
        icon="minus"
        :aria-label="t('insights.graph.zoomOut')"
        @click="emit('zoomOut')"
      />
      <span class="insights-graph-toolbar__percent">{{ t('insights.graph.zoomLevel', { percent: zoom }) }}</span>
      <KestrelUiButton
        variant="icon"
        size="sm"
        icon="plus"
        :aria-label="t('insights.graph.zoomIn')"
        @click="emit('zoomIn')"
      />
      <KestrelUiButton
        variant="icon"
        size="sm"
        icon="layout-grid"
        :aria-label="t('insights.graph.fitView')"
        @click="emit('fit')"
      />
    </div>
    <KestrelUiButton
      v-if="!listOnly && view === 'graph'"
      variant="icon"
      size="sm"
      :icon="fullscreen ? 'minimize' : 'maximize'"
      :aria-pressed="fullscreen"
      :aria-label="t(fullscreen ? 'insights.graph.exitFullscreen' : 'insights.graph.fullscreen')"
      @click="emit('fullscreen')"
    />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-toolbar {
    @include mixins.control-line;
    @include mixins.bar-height;
    display: flex;
    flex: none;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-8);
    padding-inline: var(--k-space-8) var(--k-space-6);
    background: var(--k-bg-surface);

    &__search {
      display: flex;
      align-items: center;
      inline-size: 16rem;
      max-inline-size: 100%;
    }

    &__segment {
      display: flex;
    }

    &__found {
      flex: none;
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      white-space: nowrap;

      &:not(:empty) {
        margin-inline-start: var(--k-space-6);
      }
    }

    &__line {
      flex: none;
      fill: none;
      stroke: currentcolor;
      stroke-width: 2;

      &[data-kind='events'] {
        stroke: var(--k-link-visited);
      }

      &[data-kind='pipelines'] {
        stroke: var(--k-accent);
      }

      &[data-kind='triggers'] {
        stroke: var(--k-warning-icon);
      }
    }

    &__spacer {
      flex: 1 1 0;
    }

    &__zoom {
      display: flex;
      align-items: center;
      gap: var(--k-space-2);
    }

    &__percent {
      min-inline-size: 2.75rem;
      text-align: center;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 40rem) {
      padding-inline-end: var(--k-space-8);

      &__search {
        inline-size: 100%;
      }
    }
  }
}
</style>
