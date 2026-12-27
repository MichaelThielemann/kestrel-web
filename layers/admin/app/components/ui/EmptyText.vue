<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

type Shape = { as?: 'p' | 'span'; value?: string | number | null } | { as?: 'td'; value?: never }

const props = withDefaults(defineProps<Shape & { size?: 'sm' | 'md'; label?: string }>(), {
  as: 'p',
  size: 'md',
  value: undefined,
  label: undefined,
})

const { t } = useT()
const present = computed(
  () => props.value !== undefined && props.value !== null && props.value !== '' && props.value !== '—',
)
const root = useTemplateRef<HTMLElement>('root')

defineExpose({ focus: () => root.value?.focus() })
</script>

<template>
  <template v-if="present">{{ value }}</template>
  <component :is="as" v-else ref="root" class="ui-empty-text" :class="{ 'ui-empty-text--sm': size === 'sm' }"
    ><slot
      ><span aria-hidden="true">—</span><span class="ui-empty-text__sr">{{ label ?? t('common.noValue') }}</span></slot
    ></component
  >
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-empty-text.ui-empty-text {
    color: var(--k-text-secondary);
  }

  td.ui-empty-text.ui-empty-text {
    text-align: center;
  }

  .ui-empty-text--sm {
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .ui-empty-text__sr {
    @include mixins.sr-only;
  }
}
</style>
