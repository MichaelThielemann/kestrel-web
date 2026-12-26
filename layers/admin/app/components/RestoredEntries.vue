<script setup lang="ts">
import type { RestoredNotice } from '../utils/restore-notes'

defineProps<{ heading: string, notices: readonly RestoredNotice[] }>()
</script>

<template>
  <section class="restored-entries">
    <h3 class="restored-entries__heading">{{ heading }}</h3>
    <KestrelRestoredNote v-for="(notice, i) in notices" :key="i" :notice="notice" class="restored-entries__note" />
  </section>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.restored-entries:not(:first-child) {
  padding-block-start: var(--k-space-8);
}

.restored-entries__heading {
  @include mixins.result-heading;
}

.restored-entries__note + .restored-entries__note {
  margin-block-start: var(--k-space-8);
}
</style>
