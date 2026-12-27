<script setup lang="ts">
import type { ConfigRow } from '#kestrel-admin/utils/insights-config'
import { configHasDefault, configSetText } from '#kestrel-admin/utils/insights-config'
import { configSourceLabel, isConfigRedacted, moduleRoute } from '#kestrel-admin/utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ rows: readonly ConfigRow[]; showModule?: boolean; statusHints?: boolean; sticky?: boolean }>()
const { t } = useT()

function statusHint({ variable, category }: ConfigRow): string | undefined {
  if (category !== 'default') return undefined
  return variable.source === undefined
    ? t('insights.defaultHint')
    : t('insights.defaultHintFromSource', { source: configSourceLabel(variable.source, t) })
}
</script>

<template>
  <KestrelUiTable class="insights-table insights-config-table" stack :sticky="sticky">
    <template #head>
      <th v-if="showModule" scope="col" class="insights-config-table__col-module">{{ t('insights.colModule') }}</th>
      <th scope="col" class="insights-config-table__col-key">{{ t('insights.config.colKey') }}</th>
      <th scope="col" class="insights-config-table__col-value">{{ t('insights.colDefault') }}</th>
      <th scope="col" class="insights-config-table__col-value">{{ t('insights.config.colSet') }}</th>
      <th scope="col" class="insights-config-table__col-status">{{ t('insights.colStatus') }}</th>
    </template>
    <template #body>
      <tr
        v-for="row in rows"
        :key="`${row.module}:${row.variable.path}`"
        :class="{ 'insights-config-table__row--danger': row.category === 'notOk' }"
      >
        <td v-if="showModule" class="insights-config-table__module">
          <NuxtLink :to="moduleRoute(row.module)">{{ row.module }}</NuxtLink>
        </td>
        <td class="insights-config-table__key">
          <div class="insights-config-table__key-line">
            <KestrelUiCode plain class="insights-config-table__path"
              ><KestrelUiClipped :text="row.variable.path"
                ><KestrelUiBreakableText :text="row.variable.path" /></KestrelUiClipped
            ></KestrelUiCode>
            <KestrelUiBadge
              v-if="row.variable.required"
              variant="outline"
              tone="strong"
              class="insights-config-table__required"
              >{{ t('insights.config.required') }}</KestrelUiBadge
            >
            <span class="insights-config-table__type">{{ row.variable.type }}</span>
          </div>
        </td>
        <td class="insights-config-table__value">
          <KestrelInsightsConfigValue
            v-if="configHasDefault(row.variable)"
            :variable="row.variable"
            :field="row.category === 'default' ? 'effective' : 'default'"
            clamp
          />
          <KestrelUiEmptyText v-else as="span">{{ t('insights.config.noDefault') }}</KestrelUiEmptyText>
        </td>
        <td class="insights-config-table__value">
          <KestrelInsightsConfigValue
            v-if="
              (isConfigRedacted(row.variable) && row.variable.set && row.category !== 'default') ||
              configSetText(row.variable) !== null
            "
            :variable="row.variable"
            clamp
          />
          <KestrelUiEmptyText v-else-if="row.variable.set" as="span" />
          <KestrelUiEmptyText v-else as="span">{{ t('insights.config.notSet') }}</KestrelUiEmptyText>
        </td>
        <td class="insights-config-table__status">
          <KestrelUiTooltip v-if="statusHints && statusHint(row)" touch>
            <KestrelInsightsConfigStatus :variable="row.variable" :category="row.category" tabindex="0" />
            <template #content>{{ statusHint(row) }}</template>
          </KestrelUiTooltip>
          <KestrelInsightsConfigStatus v-else :variable="row.variable" :category="row.category" />
        </td>
      </tr>
    </template>
  </KestrelUiTable>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-config-table {
    @media (min-width: 40.0625rem) {
      min-inline-size: 48rem;
      table-layout: fixed;
    }

    &__col-module {
      width: 10rem;
    }

    &__col-key {
      width: 28%;
    }

    &__col-status {
      width: 12rem;
    }

    &__module,
    &__status {
      white-space: nowrap;
    }

    &__module {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &__key-line {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: var(--k-space-4) var(--k-space-6);

      > .ui-badge {
        align-self: center;
      }

      code {
        font-size: var(--k-text-md);
        line-height: var(--k-leading-md);
      }
    }

    &__path {
      display: inline-flex;
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
    }

    &__type {
      color: var(--k-text-muted);
      font-family: var(--k-font-mono);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__value {
      @media (min-width: 40.01rem) {
        max-width: 0;
      }
    }

    &__row--danger,
    &__row--danger:hover {
      background: var(--k-danger-tint);
    }
  }
}
</style>
