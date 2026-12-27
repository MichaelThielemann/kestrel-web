<script setup lang="ts">
defineProps<{
  name: string
  text: string
  help?: string
  emptyLabel: string
  canEmpty: boolean
  busy?: boolean
  blockedBy?: string
}>()
const emit = defineEmits<{ empty: [] }>()
</script>

<template>
  <div class="trash-bar">
    <KestrelUiHeadingHelp class="trash-bar__text" :name="name">
      <p>{{ text }}</p>
      <template v-if="help" #help>{{ help }}</template>
    </KestrelUiHeadingHelp>
    <KestrelUiButton
      v-if="canEmpty"
      size="sm"
      variant="danger-ghost"
      icon="trash"
      class="trash-bar__empty"
      :disabled="busy"
      :aria-disabled="blockedBy ? true : undefined"
      :aria-describedby="blockedBy"
      @click="emit('empty')"
      >{{ emptyLabel }}</KestrelUiButton
    >
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.trash-bar {
  @include mixins.list-bar;

  &__text {
    flex: 1 1 14rem;
    padding-inline-start: var(--k-space-4);
    color: var(--k-text-secondary);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
  }

  &__empty {
    margin-inline-start: auto;
  }
}
</style>
