<script setup lang="ts">
defineProps<{ label?: string; shortcut?: string }>()
</script>

<template>
  <span class="ui-key-tip"
    ><span v-if="label">{{ label }}</span> <KestrelUiKbd v-if="shortcut">{{ shortcut }}</KestrelUiKbd></span
  >
</template>

<style lang="scss" scoped>
.ui-key-tip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6);
}
</style>
