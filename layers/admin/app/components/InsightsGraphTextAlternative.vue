<script setup lang="ts">
import { computed } from 'vue'
import { levelText } from '#kestrel-admin/utils/insights-levels'
import { useT } from '#kestrel-admin/composables/useT'

interface Connections {
  label: string
  names: string[]
}

const props = defineProps<{
  modules: { id: string; label: string; level: number; incoming: Connections[]; outgoing: Connections[] }[]
}>()

const { t } = useT()

const levels = computed(() =>
  [...new Set(props.modules.map((module) => module.level))]
    .sort((a, b) => a - b)
    .map((level) => ({
      level,
      ...levelText(t, level),
      modules: props.modules.filter((module) => module.level === level),
    })),
)
</script>

<template>
  <div class="insights-graph-text">
    <section v-for="group in levels" :key="group.level" class="insights-graph-text__level">
      <h3 class="insights-graph-text__heading">
        {{ group.title }}<span class="insights-graph-text__sentence">{{ group.sentence }}</span>
      </h3>
      <ul class="insights-graph-text__list" :aria-label="`${t('insights.graph.moduleAndConnections')}: ${group.title}`">
        <li v-for="module in group.modules" :key="module.id" class="insights-graph-text__item">
          <strong class="insights-graph-text__name">{{ module.label }}</strong>
          <template v-for="direction in ['incoming', 'outgoing'] as const" :key="direction">
            <div>
              {{
                module[direction].length
                  ? `${t(`insights.graph.${direction}`)}:`
                  : `${t(`insights.graph.${direction}`)}: ${t('insights.graph.noEdges')}`
              }}
            </div>
            <KestrelUiFactList
              v-if="module[direction].length"
              class="insights-graph-text__connections"
              labels="secondary"
            >
              <template v-for="connection in module[direction]" :key="connection.label">
                <dt>{{ connection.label }}</dt>
                <dd>
                  <div class="insights-chips">
                    <KestrelUiBadge
                      v-for="name in connection.names"
                      :key="name"
                      variant="outline"
                      wrap
                      class="insights-chip"
                      ><KestrelInsightsName :name="name"
                    /></KestrelUiBadge>
                  </div>
                </dd>
              </template>
            </KestrelUiFactList>
          </template>
        </li>
      </ul>
    </section>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-graph-text {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    margin: var(--k-space-6) 0 0;
    padding-inline: var(--k-space-4);

    &__level {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }

    &__heading {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      margin: 0;
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
    }

    &__sentence {
      color: var(--k-text-secondary);
      font-weight: var(--k-weight-regular);
    }

    &__list {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    &__name {
      display: block;
      color: var(--k-text);
      font-weight: var(--k-weight-medium);
    }
  }
}
</style>
