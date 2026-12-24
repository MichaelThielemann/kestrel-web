<script setup lang="ts">
import UiButton from './Button.vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ removable: boolean; applyDisabled?: boolean }>()
const emit = defineEmits<{ remove: []; apply: [] }>()

const { t } = useT()
</script>

<template>
  <div class="ui-rt-link-actions">
    <UiButton v-if="removable" type="button" size="sm" variant="danger-ghost" icon="trash" @click="emit('remove')">{{ t('richtext.removeLink') }}</UiButton>
    <UiButton type="button" size="sm" variant="primary" class="ui-rt-link-actions__apply" :disabled="applyDisabled" @click="emit('apply')">{{ t('richtext.apply') }}</UiButton>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-rt-link-actions {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    gap: var(--k-space-6);

    &__apply {
      margin-inline-start: auto;
    }

    @container rt-link (max-width: 16rem) {
      > .ui-button {
        flex: 1 1 100%;
      }
    }
  }
}
</style>
