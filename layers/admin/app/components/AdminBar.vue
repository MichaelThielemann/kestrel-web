<script setup lang="ts">
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
const props = defineProps<{ title?: string }>()
useAdminTitle(() => props.title)
</script>

<template>
  <header class="admin-bar">
    <div class="admin-bar__head">
      <slot name="title">
        <h1 v-if="title" class="admin-bar__title">{{ title }}</h1>
      </slot>
      <p v-if="$slots.context" class="admin-bar__context"><slot name="context" /></p>
    </div>
    <div v-if="$slots.tabs" class="admin-bar__tabs">
      <slot name="tabs" />
    </div>
    <div class="admin-bar__end">
      <div v-if="$slots.default" class="admin-bar__actions">
        <slot />
      </div>
      <KestrelAdminAccount />
    </div>
  </header>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6) var(--k-space-8);
    flex: 0 0 auto;
    min-width: 0;
    min-height: var(--k-h-bar);
    padding: var(--k-space-6) var(--k-space-8) var(--k-space-6) var(--k-space-12);
    border-bottom: 1px solid var(--k-border);
    background: var(--k-bg-surface);

    &__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--k-space-2) var(--k-space-10);
      min-width: 0;
    }

    &__title {
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__context {
      min-width: 0;
      overflow-wrap: anywhere;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__tabs {
      display: flex;
      align-self: stretch;
      min-width: 0;
      max-width: 100%;
      margin-block: calc(-1 * var(--k-space-6));

      .ui-tabs--segmented {
        border-block-end: 0;
      }
    }

    &__end {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      min-width: 0;
      margin-inline-start: auto;
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-8);
      min-width: 0;
    }
  }

  @media (max-width: 40rem) {
    .admin-bar {
      position: relative;
      padding-inline-end: calc(var(--k-space-8) + 28px + var(--k-space-8));
    }

    .admin-bar__end {
      display: contents;
    }

    .admin-bar__actions {
      margin-inline-start: auto;
    }

    .admin-bar .admin-account__trigger {
      position: absolute;
      inset-block-start: calc((var(--k-h-bar) - 28px) / 2);
      inset-inline-end: var(--k-space-8);
    }

    .admin-bar__tabs {
      order: 3;
      flex: 1 0 100%;
      margin-block-start: 0;
    }
  }
}
</style>
