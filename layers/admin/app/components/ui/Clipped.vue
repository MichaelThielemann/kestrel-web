<script setup lang="ts">
import { ref } from 'vue'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ text: string }>()

const el = ref<HTMLElement | null>(null)
const clipped = useTruncated(el, () => props.text)
</script>

<template>
  <KestrelUiTooltip touch :disabled="!clipped">
    <span ref="el" class="ui-clipped" v-bind="$attrs" :tabindex="clipped ? 0 : undefined"><slot>{{ text }}</slot></span>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-clipped {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
