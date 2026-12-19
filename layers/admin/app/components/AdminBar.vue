<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { overflows } from '../utils/row-fit'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  title?: string
  tabbed?: boolean
  moreItems?: MenuItem[]
  moreMark?: 'attention' | 'busy'
  moreMarkLabel?: string
}>()
const emit = defineEmits<{ moreSelect: [value: string] }>()
useAdminTitle(() => props.title)

const { t } = useT()
const isPhone = useIsPhone()
const fitting = computed(() => props.tabbed === true && !isPhone.value)
const room = ref<HTMLElement | null>(null)
const inline = ref<HTMLElement | null>(null)
const tooWide = ref(false)
const collapsed = computed(() => fitting.value && tooWide.value && (props.moreItems?.length ?? 0) > 0)
let observer: ResizeObserver | null = null

function measure() {
  const box = room.value
  const actions = inline.value
  tooWide.value = fitting.value && box !== null && actions !== null && overflows(actions.offsetWidth, box.clientWidth)
}

function observe() {
  observer?.disconnect()
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(measure)
  if (room.value) observer.observe(room.value)
  if (inline.value) observer.observe(inline.value)
}

onMounted(() => {
  measure()
  observe()
})

onUnmounted(() => {
  observer?.disconnect()
  observer = null
})

const stopFit = watch(fitting, () => {
  measure()
  observe()
})
onUnmounted(stopFit)
</script>

<template>
  <header class="admin-bar" :class="{ 'admin-bar--tabbed': tabbed }">
    <div class="admin-bar__head">
      <slot name="title">
        <h1 v-if="title" class="admin-bar__title">{{ title }}</h1>
      </slot>
      <p v-if="$slots.context && !fitting" class="admin-bar__context"><slot name="context" /></p>
    </div>
    <div v-if="$slots.tabs" class="admin-bar__tabs">
      <slot name="tabs" />
    </div>
    <div class="admin-bar__end">
      <p v-if="$slots.context && fitting" class="admin-bar__context admin-bar__context--end"><slot name="context" /></p>
      <div v-if="$slots.default && tabbed" ref="room" class="admin-bar__actions admin-bar__actions--fit" :data-collapsed="collapsed || undefined">
        <div ref="inline" class="admin-bar__inline" :inert="collapsed || undefined" :aria-hidden="collapsed || undefined">
          <slot />
        </div>
        <template v-if="collapsed">
          <KestrelUiActionMenu :items="moreItems ?? []" :label="t('common.moreActions')" trigger-class="ui-button ui-button--ghost ui-button--sm admin-bar__more" @select="emit('moreSelect', $event)">
            <span class="admin-bar__mark" :data-mark="moreMark ?? 'none'" aria-hidden="true" />
            <span>{{ t('common.more') }}</span>
            <KestrelUiIcon name="chevron-down" :size="16" />
          </KestrelUiActionMenu>
          <span class="admin-bar__live" role="status">{{ moreMarkLabel }}</span>
        </template>
      </div>
      <div v-else-if="$slots.default" class="admin-bar__actions">
        <slot />
      </div>
      <KestrelAdminAccount />
    </div>
  </header>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-6) var(--k-space-8);
    flex: 0 0 auto;
    min-width: 0;
    min-height: var(--k-h-bar);
    padding: var(--k-space-6) var(--k-space-8) var(--k-space-6) var(--k-space-12);
    border-bottom: 1px solid var(--k-border);
    background: var(--k-bg-surface);

    &__head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--k-space-2) var(--k-space-10);
      min-width: 0;
    }

    &__title {
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
      color: var(--k-text);
    }

    &__context {
      min-width: 0;
      overflow-wrap: anywhere;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__tabs {
      display: flex;
      align-self: stretch;
      min-width: 0;
      max-width: 100%;
      margin-block: calc(-1 * var(--k-space-6));

      .ui-tabs--segmented {
        border-block-end: 0;
      }
    }

    &__end {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      min-width: 0;
      margin-inline-start: auto;
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-8);
      min-width: 0;
    }

    &__inline {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-8);
      min-width: 0;
    }

    &__live {
      @include mixins.sr-only;
    }

    &__more {
      gap: var(--k-space-4);
    }

    &__mark {
      display: block;
      flex: 0 0 auto;
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background: var(--k-warning-icon);

      &[data-mark='busy'] {
        background: var(--k-accent);
      }

      &[data-mark='none'] {
        opacity: 0;
      }
    }
  }

  @media (min-width: 40.0625rem) {
    .admin-bar--tabbed {
      display: grid;
      grid-template-columns: auto minmax(0, max-content) minmax(calc(80px + var(--k-space-8) + 28px), 1fr);
      align-items: center;
      column-gap: var(--k-space-8);
      block-size: var(--k-h-bar);
      min-block-size: 0;
      padding-block: 0;

      .admin-bar__head {
        flex-wrap: nowrap;
        white-space: nowrap;
      }

      .admin-bar__tabs {
        align-self: stretch;
        margin-block: 0;
      }

      .admin-bar__end {
        justify-content: flex-end;
        margin-inline-start: 0;
      }

      .admin-bar__context--end {
        flex: 1 1 auto;
        overflow: hidden;
        text-align: end;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .admin-bar__actions--fit {
        position: relative;
        display: flex;
        flex: 1 1 0;
        align-items: center;
        justify-content: flex-end;
      }

      .admin-bar__inline {
        flex: 0 0 auto;
        flex-wrap: nowrap;
        inline-size: max-content;
      }

      .admin-bar__actions--fit[data-collapsed] .admin-bar__inline {
        position: absolute;
        inset-inline-end: 0;
        opacity: 0;
        pointer-events: none;
      }
    }
  }

  @media (max-width: 40rem) {
    .admin-bar {
      position: relative;
      padding-inline-end: calc(var(--k-space-8) + 28px + var(--k-space-8));
    }

    .admin-bar__end {
      display: contents;
    }

    .admin-bar__actions {
      margin-inline-start: auto;
    }

    .admin-bar .admin-account__trigger {
      position: absolute;
      inset-block-start: calc((var(--k-h-bar) - 28px) / 2);
      inset-inline-end: var(--k-space-8);
    }

    .admin-bar__tabs {
      order: 3;
      flex: 1 0 100%;
      margin-block-start: 0;
    }
  }
}
</style>
