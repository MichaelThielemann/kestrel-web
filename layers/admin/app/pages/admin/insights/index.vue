<script setup lang="ts">
import {
  INSIGHTS_TABS,
  insightsTabFromQuery,
  isInsightsTab,
  type InsightsTabId,
} from '#kestrel-admin/utils/insights-tabs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useInsights } from '#kestrel-admin/composables/useInsights'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { useOpenedDirectly } from '#kestrel-admin/composables/useOpenedDirectly'
import { useT } from '#kestrel-admin/composables/useT'
import { configNotOkCount } from '#kestrel-admin/utils/insights-config'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const route = useRoute()
const router = useRouter()
const { t, lang } = useT()
const capabilities = useCapabilities()
const hasManifestCapability = computed(() => capabilities.has('insightsManifest'))
const { manifest, availability, error, loadManifest } = useInsights()

const openedDirectly = useOpenedDirectly()
const loaded = hasManifestCapability.value ? loadManifest() : null
if (!openedDirectly) await loaded

const view = computed(() => {
  if (!hasManifestCapability.value) return 'missing'
  if (availability.value === 'notFound' || availability.value === 'forbidden' || availability.value === 'error')
    return availability.value
  return manifest.value ? 'ready' : 'loading'
})

const activeTab = computed<InsightsTabId>(() => insightsTabFromQuery(route.query.tab))

function setTab(tab: InsightsTabId) {
  return router.replace({ query: { ...route.query, tab } })
}

const tabItems = computed(() =>
  INSIGHTS_TABS.map((id) => ({
    id,
    label: t(`insights.tabs.${id}`),
    count: id === 'config' && manifest.value ? configNotOkCount(manifest.value) : 0,
  })),
)

const facts = computed(() => {
  if (!manifest.value) return []
  const modules = manifest.value.modules.length
  const pipelines = manifest.value.pipelines.length
  const moduleText = t(
    pluralRule(lang.value, modules) === 'one' ? 'insights.moduleCount_one' : 'insights.moduleCount_other',
    { count: modules },
  )
  const pipelineText = t(
    pluralRule(lang.value, pipelines) === 'one' ? 'insights.pipelineCount_one' : 'insights.pipelineCount_other',
    { count: pipelines },
  )
  return [t('insights.coreVersion', { version: manifest.value.core.version }), moduleText, pipelineText]
})

const { reloading, recovered, reload } = useLoadRetry(
  () => loadManifest(true),
  () => view.value === 'error',
  computed(() => ({ focusTitle: () => document.getElementById(`insights-tab-${activeTab.value}`)?.focus() })),
)

function onTabSelect(id: string) {
  if (isInsightsTab(id)) void setTab(id)
}
</script>

<template>
  <section class="insights">
    <KestrelAdminBar tabbed :title="t('insights.title')">
      <template v-if="manifest" #context="{ end }"
        ><KestrelUiDotList :inline="end"
          ><span v-for="(fact, n) in facts" :key="n" class="insights__fact">{{ fact }}</span></KestrelUiDotList
        ></template
      >
      <template v-if="view === 'ready'" #tabs>
        <KestrelUiTabList
          class="insights__tablist"
          :tabs="tabItems"
          :model-value="activeTab"
          id-prefix="insights"
          overflow="menu"
          :label="t('insights.tabsLabel')"
          @update:model-value="onTabSelect"
        >
          <template #tab="{ tab }"><KestrelInsightsTabLabel :label="tab.label" :count="tab.count" /></template>
        </KestrelUiTabList>
      </template>
    </KestrelAdminBar>

    <div class="insights__body">
      <KestrelUiLiveStatus :message="recovered" />
      <KestrelInsightsBootWarnings v-if="manifest" :warnings="manifest.warnings" />

      <KestrelUiLoadingText v-if="view === 'loading'" class="insights__loading">{{
        t('common.loading')
      }}</KestrelUiLoadingText>
      <KestrelBlockedView
        v-else-if="view === 'missing'"
        class="insights__missing"
        :title="t('capability.unavailable')"
      />
      <KestrelUiAlert v-else-if="view === 'notFound'" variant="info">{{ t('insights.notAvailable') }}</KestrelUiAlert>
      <KestrelBlockedView v-else-if="view === 'forbidden'" :title="t('insights.forbidden')" />
      <KestrelUiAlert v-else-if="view === 'error'" variant="error">
        <KestrelUiMessageLines :text="error" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            @click="reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>

      <div v-else-if="view === 'ready' && manifest" class="insights__tabs">
        <div
          v-for="tab in INSIGHTS_TABS"
          :id="`insights-panel-${tab}`"
          :key="tab"
          role="tabpanel"
          class="insights__panel"
          :aria-labelledby="`insights-tab-${tab}`"
          :hidden="tab !== activeTab"
        >
          <template v-if="tab === activeTab">
            <KestrelInsightsConfig v-if="tab === 'config'" :manifest="manifest" />
            <KestrelInsightsModules v-else-if="tab === 'modules'" :manifest="manifest" />
            <KestrelInsightsPipelines v-else-if="tab === 'pipelines'" :manifest="manifest" />
            <KestrelInsightsTriggers v-else-if="tab === 'triggers'" :manifest="manifest" />
            <KestrelInsightsLive v-else-if="tab === 'live'" :manifest="manifest" />
            <KestrelInsightsGraph v-else-if="tab === 'graph'" :manifest="manifest" />
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style lang="scss">
@use '../../../assets/scss/mixins';
@use '../../../assets/scss/scope' as *;

#{$root} {
  .insights {
    @include mixins.page-frame;

    &__tablist {
      max-width: 100%;
    }

    &__fact {
      white-space: nowrap;
    }

    &__body {
      @include mixins.list-body;
      overflow: clip;

      > :not(.insights__tabs, .blocked-view) {
        margin: var(--k-space-8) var(--k-space-8) 0;
      }

      > .insights-warnings + .insights__tabs {
        margin-block-start: var(--k-space-8);
      }

      > .insights__loading {
        margin: var(--k-space-12);
      }
    }

    &__tabs {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }

    &__panel {
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      @include mixins.focus-room;

      &[hidden] {
        display: none;
      }

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
    }
  }
}
</style>
