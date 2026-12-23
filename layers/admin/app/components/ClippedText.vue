<script setup lang="ts">
import { ref } from 'vue'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

const props = defineProps<{ text: string }>()
const el = ref<HTMLElement | null>(null)
const clipped = useTruncated(el, () => props.text)
</script>

<template>
  <KestrelUiTooltip :disabled="!clipped" touch>
    <span ref="el" class="clipped-text" :tabindex="clipped ? 0 : undefined">{{ text }}</span>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .clipped-text {
  @include mixins.focus-ring;
  display: inline-block;
  max-inline-size: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;

  @media (max-width: 40rem) {
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
</style>
