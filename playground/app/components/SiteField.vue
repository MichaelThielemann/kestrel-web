<script setup lang="ts">
defineProps<{ inputId: string; label: string; labelLang?: string }>()
</script>

<template>
  <div class="site-field">
    <label :for="inputId" :lang="labelLang">{{ label }}</label>
    <slot />
  </div>
</template>

<style lang="scss">
.site-field {
  display: grid;
  align-content: start;
  gap: var(--space-2);
  min-width: 0;

  label {
    font-weight: var(--weight-bold);
  }
  input,
  select {
    box-sizing: border-box;
    width: 100%;
    min-height: 2.75rem;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-text-muted);
    border-radius: var(--radius-md);
    background: var(--site-bg, transparent);
    color: inherit;
    font: inherit;

    &:focus-visible {
      outline: 2px solid var(--color-primary);
      outline-offset: 2px;
    }
  }
  select {
    appearance: none;
    padding-right: var(--space-8);
    background-image:
      linear-gradient(45deg, transparent 50%, currentColor 0), linear-gradient(-45deg, transparent 50%, currentColor 0);
    background-position:
      right 1.0625rem center,
      right 0.75rem center;
    background-size: 0.3125rem 0.3125rem;
    background-repeat: no-repeat;

    @media (forced-colors: active) {
      appearance: auto;
      padding-right: var(--space-3);
      background-image: none;
    }
  }
  input::-webkit-search-cancel-button {
    appearance: none;
    width: 1.5rem;
    height: 1.5rem;
    cursor: pointer;
    background:
      linear-gradient(45deg, transparent calc(50% - 1px), currentColor 0 calc(50% + 1px), transparent 0) center / 50%
        50% no-repeat,
      linear-gradient(-45deg, transparent calc(50% - 1px), currentColor 0 calc(50% + 1px), transparent 0) center / 50%
        50% no-repeat;

    @media (forced-colors: active) {
      forced-color-adjust: none;
      color: FieldText;
    }
  }
}
</style>
