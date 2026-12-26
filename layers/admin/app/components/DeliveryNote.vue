<script setup lang="ts">
import type { WithheldRow } from '../utils/withheld-messages'
import BreakablePath from './BreakablePath.vue'
import RenderFailureList from './RenderFailureList.vue'
import type { RenderFailureView } from '../utils/render-failure'
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{
  tone: 'failed' | 'info'
  text: string
  cause?: string | null
  visitors?: string
  fix?: string
  server?: string
  failure?: RenderFailureView
  rows: WithheldRow[]
  more: number
}>(), { cause: undefined, visitors: undefined, fix: undefined, server: undefined, failure: undefined })

const { t } = useT()
</script>

<template>
  <div class="delivery-note" :data-tone="tone">
    <div class="delivery-note__head">
      <KestrelUiIcon :name="tone === 'failed' ? 'circle-x' : 'info'" :size="16" />
      <div class="delivery-note__text">
        <p>{{ text }} <slot /></p>
        <KestrelUiFailureLines v-if="cause || cause === null || (visitors && !failure) || fix || server" :cause="cause" :fix="fix" :server="server">
          <span v-if="visitors && !failure" class="delivery-note__visitors">{{ visitors }}</span>
        </KestrelUiFailureLines>
        <RenderFailureList v-if="failure" :failure="failure"><p v-if="visitors" class="delivery-note__visitors">{{ visitors }}</p></RenderFailureList>
      </div>
    </div>
    <ul v-if="rows.length || more > 0" class="delivery-note__list">
      <li v-for="row in rows" :key="row.key">
        <NuxtLink v-if="row.to" :to="row.to"><BreakablePath :path="row.path" /></NuxtLink>
        <BreakablePath v-else :path="row.path" />
        <template v-if="row.target !== undefined">
          {{ ' ' }}<span aria-hidden="true">→</span>{{ ' ' }}
          <span class="delivery-note__sr">{{ t('delivery.redirectsTo') }}</span>{{ ' ' }}
          <BreakablePath :path="row.target" />
        </template>
        <template v-if="row.note">{{ ' ' }}<span class="delivery-note__aside">({{ row.note }})</span></template>
        <span v-if="row.visitors" class="delivery-note__visitors">{{ row.visitors }}</span>
      </li>
      <li v-if="more > 0">{{ t('delivery.withheldMore', { n: more }) }}</li>
    </ul>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-note__sr { @include mixins.sr-only; }

  .delivery-note {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__head {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      color: var(--k-text-secondary);

      > svg {
        flex: none;
        margin-top: 0.125rem;
      }
    }

    &[data-tone='failed'] .delivery-note__head {
      color: var(--k-text);

      > svg {
        color: var(--k-danger-text);
      }
    }

    &__text {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    &__aside {
      color: var(--k-text-secondary);
    }

    &__visitors {
      display: block;
      margin: 0;
    }

    &__list {
      overflow-wrap: anywhere;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      margin: 0;
      padding: 0 0 0 calc(var(--k-space-6) + 16px);
      list-style: none;
      color: var(--k-text);
    }
  }
}
</style>
