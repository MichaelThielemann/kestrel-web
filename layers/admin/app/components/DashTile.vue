<script setup lang="ts">
const props = defineProps<{ to: string; icon: string; name: string; value: number | string | null; error?: string | null }>()

const numeric = computed(() => typeof props.value === 'number')
</script>

<template>
  <NuxtLink :to="to" class="dash__card">
    <span class="dash__label">
      <KestrelUiIcon :name="icon" class="dash__icon" :size="16" />
      <span class="dash__name">{{ name }}</span>
    </span>
    <span class="dash__mode" :class="{ 'dash__mode--number': numeric }">{{ value ?? '—' }}</span>
    <span v-if="error" class="dash__tile-error" role="alert">
      <KestrelUiIcon name="circle-x" :size="14" />
      {{ error }}
    </span>
  </NuxtLink>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .dash__card {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-2);
    height: 100%;
    padding: var(--k-space-8) var(--k-space-12);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    color: var(--k-text);
    text-decoration: none;
    transition: border-color var(--k-duration) var(--k-ease);

    @include mixins.hover {
      border-color: var(--k-border-strong);
      background: var(--k-bg-subtle);
    }
  }

  .dash__label {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);
    min-width: 0;
    color: var(--k-text-secondary);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }

  .dash__icon {
    flex: 0 0 auto;
    color: var(--k-accent);
  }

  .dash__name {
    min-width: 0;
    overflow-wrap: break-word;
    font-weight: var(--k-weight-medium);
  }

  .dash__mode {
    color: var(--k-text-secondary);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &--number {
      color: var(--k-text);
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-semibold);
      font-variant-numeric: tabular-nums;
    }
  }

  .dash__tile-error {
    display: inline-flex;
    align-items: flex-start;
    gap: var(--k-space-4);
    color: var(--k-danger-text);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);

    .ui-icon {
      flex: 0 0 auto;
      margin-top: var(--k-space-2);
    }
  }
}
</style>
