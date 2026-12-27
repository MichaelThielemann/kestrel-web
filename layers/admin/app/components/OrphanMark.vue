<script setup lang="ts">
import { computed } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(
  defineProps<{
    above: unknown
    collection: string
    tabindex?: number
  }>(),
  { tabindex: 0 },
)

const { t } = useT()
const type = computed(() =>
  typeof props.above === 'object' && props.above !== null ? (Reflect.get(props.above, 'type') as unknown) : undefined,
)
const cause = computed(() => (type.value === props.collection ? 'page' : 'mount'))
</script>

<template>
  <template v-if="type !== undefined"
    >{{ ' '
    }}<KestrelUiTooltip touch>
      <KestrelUiBadge variant="warning" class="orphan-mark" :tabindex="tabindex">{{ t('list.orphan') }}</KestrelUiBadge>
      <template #content>
        {{ t(`list.orphan.${cause}`) }}
        <KestrelUiFixLine as="span" :fix="t(`list.orphan.${cause}.fix`)" />
      </template> </KestrelUiTooltip
  ></template>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .orphan-mark {
  vertical-align: middle;
}
</style>
