<script setup lang="ts">
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import type { ComponentPublicInstance } from 'vue'
import { elementOf } from '../utils/element-of'
import { noticeIcon } from '../utils/notice-icon'
import type { RenderFailureView } from '../utils/render-failure'

const props = defineProps<{ failure: RenderFailureView; leadsToFields?: boolean }>()
const emit = defineEmits<{ jump: [id: string]; place: [pointer: string] }>()

const list = useTemplateRef<ComponentPublicInstance>('list')
const more = useMoreBelow(computed(() => elementOf(list.value)))

const rows = computed(() =>
  props.failure.rows.map(({ id, place, ...row }) => {
    if (id !== undefined) return { ...row, go: () => emit('jump', id) }
    return props.leadsToFields && place !== undefined
      ? { ...row, go: () => emit('place', place) }
      : { ...row, go: undefined }
  }),
)

const capabilities = useCapabilities()
const looksUp = computed(() => capabilities.has('eventsDeliveryStatus'))
const closing = computed(() => {
  const { where, fix } = props.failure
  if (looksUp.value) return { where, fix }
  return { where: undefined, fix: [fix, where].filter(Boolean).join(' ') || undefined }
})
</script>

<template>
  <div class="render-failure">
    <KestrelUiRowList v-if="rows.length" ref="list" class="render-failure__list" :data-more="more || undefined">
      <li
        v-for="row in rows"
        :key="row.key"
        class="render-failure__row"
        :class="{ 'render-failure__row--jump': row.go }"
      >
        <KestrelUiIcon :name="noticeIcon.error" :size="14" class="render-failure__icon" />
        <div class="render-failure__text">
          <KestrelUiButton v-if="row.go" variant="bare" class="render-failure__jump" @click="row.go()">{{
            row.name
          }}</KestrelUiButton>
          <strong v-else-if="row.name" class="render-failure__name">{{ row.name }}</strong>
          <KestrelUiFailureLines :cause="row.cause" :fix="row.fix" />
        </div>
      </li>
    </KestrelUiRowList>
    <p v-if="failure.more" class="render-failure__more">{{ failure.more }}</p>
    <p v-if="closing.where" class="render-failure__where">{{ closing.where }}</p>
    <slot />
    <KestrelUiFixLine v-if="closing.fix" :fix="closing.fix" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;
@use '../assets/scss/scroll-fade' as fade;

#{$root} {
  .render-failure {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);

    &__list {
      max-block-size: min(28rem, 45vh);
      margin: 0 calc(-1 * var(--k-space-4));
      padding-inline: var(--k-space-4);
      overflow-y: auto;
      @include fade.scroll-fade;
    }

    &__row {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      padding-block: var(--k-space-6);
    }

    &__icon {
      flex: none;
      block-size: var(--k-leading-md);
      color: var(--k-danger-text);
    }

    &__row--jump > .render-failure__icon {
      block-size: var(--k-h-target-min);
    }

    &__text {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-inline-size: 0;
    }

    &__name,
    &__jump {
      font-weight: var(--k-weight-medium);
    }

    &__jump {
      min-block-size: var(--k-h-target-min);
      color: var(--k-text);
      text-align: start;
      text-decoration: underline;
      border-radius: var(--k-radius-sm);

      @include mixins.hover {
        text-decoration-thickness: 2px;
      }

      &:focus-visible {
        outline-offset: 0;
      }
    }

    &__more,
    &__where {
      margin: 0;
    }

    &__more {
      font-weight: var(--k-weight-medium);
    }
  }
}
</style>
