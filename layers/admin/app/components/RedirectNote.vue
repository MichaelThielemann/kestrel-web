<script setup lang="ts">
import UiIcon from './ui/Icon.vue'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  id: string
  text: string
  link?: boolean
}>()

const { t } = useT()
</script>

<template>
  <p :id="id" class="redirect-note">
    <UiIcon :name="noticeIcon.warning" :size="14" class="redirect-note__icon" />
    <span>
      {{ text }}
      <NuxtLink v-if="link" to="/admin/system?tab=redirects" class="redirect-note__link">{{ t('redirects.note.open') }}</NuxtLink>
    </span>
  </p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .redirect-note {
    display: flex;
    gap: var(--k-space-4);
    align-items: flex-start;
    margin: 0;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);
    overflow-wrap: anywhere;

    &__icon { flex: none; margin-block-start: var(--k-space-2); color: var(--k-warning-icon); }
    &__link { color: var(--k-accent); font-weight: var(--k-weight-semibold); }
  }
}
</style>
