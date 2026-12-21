<script setup lang="ts">
const props = defineProps<{ command: string }>()
const words = computed(() => props.command.split(' '))
</script>

<template>
  <code class="replication-command"><template v-for="(word, n) in words" :key="n"><template v-if="n > 0">{{ ' ' }}</template><span class="replication-command__word">{{ word }}</span></template></code>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .replication-command {
    display: block;
    margin-block: var(--k-space-4);
    font-family: var(--k-font-mono);

    &__word {
      white-space: nowrap;
    }
  }
}
</style>
