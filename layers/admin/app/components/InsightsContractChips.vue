<script setup lang="ts">
defineProps<{ kind: 'provides' | 'requires' | 'optional'; names: readonly string[] }>()
</script>

<template>
  <KestrelUiEmptyText v-if="names.length === 0" as="span" />
  <KestrelUiBadge
    v-for="name in names"
    :key="name"
    variant="outline"
    :tone="kind === 'provides' ? 'accent' : 'neutral'"
    :tinted="kind === 'provides'"
    :dashed="kind === 'optional'"
    wrap
    class="insights-chip"
    >{{ name }}</KestrelUiBadge
  >
</template>
