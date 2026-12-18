<script setup lang="ts">
import { INSIGHTS_TABS, insightsTabFromQuery, isInsightsTab, type InsightsTabId } from '#kestrel-admin/utils/insights-tabs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useInsights } from '#kestrel-admin/composables/useInsights'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const route = useRoute()
const router = useRouter()
const { t } = useT()
const capabilities = useCapabilities()
const hasManifestCapability = computed(() => capabilities.has('insightsManifest'))
const { manifest, availability, error, loadManifest } = useInsights()

if (hasManifestCapability.value) await loadManifest()

const activeTab = computed<InsightsTabId>(() => insightsTabFromQuery(route.query.tab))

function setTab(tab: InsightsTabId) {
  return router.replace({ query: { ...route.query, tab } })
}

const tabItems = computed(() => INSIGHTS_TABS.map((id) => ({ id, label: t(`insights.tabs.${id}`) })))

function onTabSelect(id: string) {
  if (isInsightsTab(id)) void setTab(id)
}
</script>

<template>
  <section class="insights">
    <header class="insights__head">
      <h1 class="insights__title">{{ t('insights.title') }}</h1>
      <p v-if="manifest" class="insights__meta">{{ t('insights.coreVersion', { version: manifest.core.version }) }} · {{ t(manifest.modules.length === 1 ? 'insights.moduleCount_one' : 'insights.moduleCount_other', { count: manifest.modules.length }) }} · {{ t(manifest.pipelines.length === 1 ? 'insights.pipelineCount_one' : 'insights.pipelineCount_other', { count: manifest.pipelines.length }) }}</p>
    </header>

    <KestrelInsightsBootWarnings v-if="manifest" :warnings="manifest.warnings" />

    <p v-if="!hasManifestCapability" class="insights__missing">{{ t('capability.unavailable') }}</p>
    <KestrelUiAlert v-else-if="availability === 'notFound'" variant="info">{{ t('insights.notAvailable') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="availability === 'forbidden'" variant="warning">{{ t('insights.forbidden') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="availability === 'error'" variant="error">{{ error }}</KestrelUiAlert>

    <div v-else-if="manifest" class="insights__tabs">
      <KestrelUiTabList
        class="insights__tablist"
        :tabs="tabItems"
        :model-value="activeTab"
        id-prefix="insights"
        :label="t('insights.tabsLabel')"
        @update:model-value="onTabSelect"
      />

      <div v-for="tab in INSIGHTS_TABS" :id="`insights-panel-${tab}`" :key="tab" role="tabpanel" class="insights__panel" :aria-labelledby="`insights-tab-${tab}`" :hidden="tab !== activeTab">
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
  </section>
</template>

<style lang="scss">
@use '../../../assets/scss/mixins';
@use '../../../assets/scss/scope' as *;

#{$root} {
  .insights {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    min-height: 0;
    overflow: hidden;
    @include mixins.focus-room;

    &__head {
      flex: 0 0 auto;
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: var(--k-space-6) var(--k-space-10);
    }

    &__title {
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);
    }

    &__meta {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__missing {
      color: var(--k-text-secondary);
    }

    &__tabs {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }

    &__tablist {
      flex: 0 0 auto;
      margin-block-end: var(--k-space-8);
    }

    &__panel {
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;

      &[hidden] {
        display: none;
      }

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }

  }
}
</style>
