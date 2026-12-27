<script setup lang="ts">
import UiIcon from './ui/Icon.vue'
import { noticeIcon } from '../utils/notice-icon'
import { fieldText } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  id: string
  text: string
  link?: boolean
  items?: readonly string[]
  more?: number
}>()

const { t } = useT()
</script>

<template>
  <div :id="id" class="redirect-note">
    <UiIcon :name="noticeIcon.warning" :size="14" class="redirect-note__icon" />
    <div class="redirect-note__body">
      <div class="redirect-note__text">
        <KestrelUiMessageLines :text="fieldText(t, text)" />
        <NuxtLink v-if="link" to="/admin/system?tab=redirects" class="redirect-note__link">{{
          t('redirects.note.open')
        }}</NuxtLink>
      </div>
      <ul v-if="items?.length" class="redirect-note__items">
        <li v-for="item in items" :key="item">{{ item }}</li>
        <li v-if="more">{{ t('redirects.rule.moreCovered', { n: more }) }}</li>
      </ul>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .redirect-note {
    display: flex;
    gap: var(--k-space-4);
    align-items: flex-start;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    color: var(--k-text-secondary);
    overflow-wrap: anywhere;

    &__icon {
      flex: none;
      margin-block-start: var(--k-space-2);
      color: var(--k-warning-icon);
    }
    &__body {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      min-inline-size: 0;
    }
    &__text {
      margin: 0;
    }
    &__items {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    &__link {
      color: var(--k-accent);
      font-weight: var(--k-weight-semibold);
    }
  }
}
</style>
