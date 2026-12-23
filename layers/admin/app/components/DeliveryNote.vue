<script setup lang="ts">
import type { WithheldRow } from '../utils/withheld-messages'
import BreakablePath from './BreakablePath.vue'
import RenderFailureList from './RenderFailureList.vue'
import type { RenderFailureView } from '../utils/render-failure'
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{
  tone: 'failed' | 'info'
  text: string
  cause?: string
  fix?: string
  server?: string
  failure?: RenderFailureView
  rows: WithheldRow[]
  more: number
}>(), { cause: undefined, fix: undefined, server: undefined, failure: undefined })

const { t } = useT()
</script>

<template>
  <div class="delivery-note" :data-tone="tone">
    <div class="delivery-note__head">
      <KestrelUiIcon :name="tone === 'failed' ? 'triangle-alert' : 'info'" :size="16" />
      <div class="delivery-note__text">
        <p>{{ text }} <slot /></p>
        <p v-if="cause" class="delivery-note__cause"><KestrelInlineCodeText :text="cause" /></p>
        <KestrelUiFixLine v-if="fix" :fix="fix" />
        <KestrelServerMessage v-if="server" :text="server" />
        <RenderFailureList v-if="failure" :failure="failure" />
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

    &__cause,
    &__aside {
      color: var(--k-text-secondary);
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
