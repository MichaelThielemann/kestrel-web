<script setup lang="ts">
import { computed, onMounted, onUnmounted, onUpdated, ref } from 'vue'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{ label: string; fade?: boolean }>(), { fade: false })

const { t } = useT()
const region = ref<HTMLElement | null>(null)
const overflowing = ref(false)
const scrolls = ref(false)
const fadeStart = ref(false)
const fadeEnd = ref(false)
const more = useMoreBelow(computed(() => (props.fade ? region.value : null)))
let resizeObserver: ResizeObserver | null = null

function update() {
  const el = region.value
  if (!el) return
  const offset = Math.abs(el.scrollLeft)
  overflowing.value = el.scrollWidth - el.clientWidth > 1
  scrolls.value = overflowing.value || el.scrollHeight - el.clientHeight > 1
  fadeStart.value = offset > 1
  fadeEnd.value = offset + el.clientWidth < el.scrollWidth - 1
}

function observe() {
  const el = region.value
  if (!el || !resizeObserver) return
  resizeObserver.observe(el)
  for (const child of Array.from(el.children)) resizeObserver.observe(child)
}

onMounted(() => {
  const el = region.value
  if (!el) return
  update()
  el.addEventListener('scroll', update, { passive: true })
  if (typeof ResizeObserver !== 'undefined') resizeObserver = new ResizeObserver(update)
  observe()
})

onUpdated(() => {
  observe()
  update()
})

onUnmounted(() => {
  region.value?.removeEventListener('scroll', update)
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div class="ui-table-scroll">
    <p v-if="overflowing" class="ui-table-scroll__hint">
      <KestrelUiIcon name="move-horizontal" :size="14" />
      {{ t('table.scrollHint') }}
    </p>
    <div
      ref="region"
      class="ui-table-scroll__region"
      :class="{ 'ui-table-scroll__region--fade': fade }"
      :data-more="more || undefined"
      :role="scrolls ? 'region' : undefined"
      :tabindex="scrolls ? 0 : undefined"
      :aria-label="scrolls ? label : undefined"
      :data-scrolls="scrolls || undefined"
      :data-fade-start="fadeStart || undefined"
      :data-fade-end="fadeEnd || undefined"
    >
      <slot />
    </div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;
@use '../../assets/scss/scroll-fade' as fade;

#{$root} .ui-table-scroll {
  container: table-scroll / inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;

  &__hint {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  &__region {
    flex: 1 1 auto;
    min-height: 0;
    overflow: visible;

    &[data-scrolls] {
      overflow: auto;
      --ui-table-sticky-top: 0;
    }

    &--fade {
      @include fade.scroll-fade;

      &::after {
        z-index: 1;
      }
    }

    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));

      .ui-table--sticky thead th {
        box-shadow: inset 0 var(--k-focus-width) var(--k-focus-ring);

        &:first-child {
          box-shadow: inset var(--k-focus-width) var(--k-focus-width) var(--k-focus-ring);
        }

        &:last-child {
          box-shadow: inset calc(-1 * var(--k-focus-width)) var(--k-focus-width) var(--k-focus-ring);
        }
      }
    }

    &[data-fade-end] {
      mask-image: linear-gradient(to right, currentcolor calc(100% - var(--k-space-24)), transparent);
    }

    &[data-fade-start] {
      mask-image: linear-gradient(to left, currentcolor calc(100% - var(--k-space-24)), transparent);
    }

    &[data-fade-start][data-fade-end] {
      mask-image: linear-gradient(
        to right,
        transparent,
        currentcolor var(--k-space-24),
        currentcolor calc(100% - var(--k-space-24)),
        transparent
      );
    }
  }
}
</style>
