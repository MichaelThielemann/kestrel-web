<script setup lang="ts">
import type { WithheldRow } from '../utils/withheld-messages'
import BreakablePath from './BreakablePath.vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ rows: readonly WithheldRow[]; more: number }>()

const { t } = useT()
</script>

<template>
  <ul v-if="rows.length || more > 0" class="delivery-rows">
    <li v-for="row in rows" :key="row.key">
      <NuxtLink v-if="row.to" :to="row.to"><BreakablePath :path="row.path" /></NuxtLink>
      <BreakablePath v-else :path="row.path" />
      <template v-if="row.target !== undefined">
        {{ ' ' }}<span aria-hidden="true">→</span>{{ ' ' }}
        <span class="delivery-rows__sr">{{ t('delivery.redirectsTo') }}</span>{{ ' ' }}
        <BreakablePath :path="row.target" />
      </template>
      <template v-if="row.note"
        >{{ ' ' }}<span class="delivery-rows__aside">({{ row.note }})</span></template
      >
      <span v-if="row.visitors" class="delivery-rows__visitors">{{ row.visitors }}</span>
    </li>
    <li v-if="more > 0">{{ t('delivery.withheldMore', { n: more }) }}</li>
  </ul>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-rows__sr {
    @include mixins.sr-only;
  }

  .delivery-rows {
    overflow-wrap: anywhere;
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--k-text);

    &__aside {
      color: var(--k-text-secondary);
    }

    &__visitors {
      display: block;
      margin: 0;
    }
  }
}
</style>
