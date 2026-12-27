<script setup lang="ts">
const LONGEST_UNBROKEN = 30

const props = defineProps<{ command: string }>()
const words = computed(() => props.command.split(' '))
</script>

<template>
  <KestrelUiCode class="replication-command" plain
    ><template v-for="(word, n) in words" :key="n"
      ><template v-if="n > 0">{{ ' ' }}</template
      ><span
        class="replication-command__word"
        :class="{ 'replication-command__word--long': word.length > LONGEST_UNBROKEN }"
        >{{ word }}</span
      ></template
    ></KestrelUiCode
  >
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .replication-command {
    display: block;
    margin-block: var(--k-space-4);

    &__word {
      white-space: nowrap;

      &--long {
        white-space: normal;
        overflow-wrap: anywhere;
      }
    }
  }
}
</style>
