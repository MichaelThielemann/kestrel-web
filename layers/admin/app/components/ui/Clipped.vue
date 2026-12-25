<script setup lang="ts">
import { ref } from 'vue'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{ text: string; limited?: boolean; wrap?: boolean; focusable?: boolean }>(), { focusable: true })

const el = ref<HTMLElement | null>(null)
const clipped = useTruncated(el, () => props.text)
</script>

<template>
  <KestrelUiTooltip touch :disabled="!clipped">
    <span ref="el" class="ui-clipped" :class="{ 'ui-clipped--limited': limited, 'ui-clipped--wrap': wrap }" v-bind="$attrs" :tabindex="focusable && clipped ? 0 : undefined"><slot>{{ text }}</slot></span>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-clipped {
    @include mixins.focus-ring;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (max-width: 40rem) {
    .ui-table--stack .ui-clipped {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }

  .ui-clipped--wrap {
    display: block;
    white-space: normal;
    overflow-wrap: normal;
  }

  .ui-clipped--limited {
    display: inline-block;
    max-inline-size: 16rem;
    vertical-align: bottom;

    @media (max-width: 40rem) {
      max-inline-size: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }
}
</style>
