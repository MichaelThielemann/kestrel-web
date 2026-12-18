<script setup lang="ts">

import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ editor: string }>()
const { t } = useT()
</script>

<template>
  <div class="editor-unsupported">
    <p class="editor-unsupported__note">{{ t('editor.unsupported', { type: editor }) }}</p>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor-unsupported {
    flex: 1 1 auto;
    min-height: 0;

    &__note {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
      padding: var(--k-space-8) var(--k-space-10);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-md);
      background: var(--k-bg-subtle);
    }
  }
}
</style>
