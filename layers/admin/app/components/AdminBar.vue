<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { overflows } from '../utils/row-fit'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  title?: string
  tabbed?: boolean
  moreItems?: MenuItem[]
}>()
const emit = defineEmits<{ moreSelect: [value: string] }>()
useAdminTitle(() => props.title)

const { t } = useT()
const isPhone = useIsPhone()
const fitting = computed(() => props.tabbed === true && !isPhone.value)
const room = ref<HTMLElement | null>(null)
const secondary = ref<HTMLElement | null>(null)
const primary = ref<HTMLElement | null>(null)
const tooWide = ref(false)
const collapsible = computed(() => (props.moreItems?.length ?? 0) > 1)
const collapsed = computed(() => fitting.value && tooWide.value && collapsible.value)
const reserve = ref<HTMLElement | null>(null)
const header = ref<HTMLElement | null>(null)
const plain = ref<HTMLElement | null>(null)
const wrapped = ref(false)
let observer: ResizeObserver | null = null
let changes: MutationObserver | null = null

const MENU_MIN_PX = 40

const stacked = ref(false)

function widthOf(selector: string): number {
  return header.value?.querySelector<HTMLElement>(selector)?.offsetWidth ?? 0
}

function titleElement(): HTMLElement | null {
  return header.value?.querySelector<HTMLElement>('.admin-bar__title') ?? null
}

function needsRows(actions: number): boolean {
  const bar = header.value
  const title = titleElement()
  if (!bar || !title) return false
  const style = getComputedStyle(bar)
  const inner = bar.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)
  const gap = Number.parseFloat(style.columnGap) || 0
  const control = widthOf('.admin-bar__tools > :last-child')
  return overflows(title.scrollWidth + gap + MENU_MIN_PX + gap + control + gap + actions + gap + widthOf('.admin-bar__tools'), inner)
}

function naturalTitleWidth(): number {
  const title = titleElement()
  if (!title) return 0
  title.style.whiteSpace = 'nowrap'
  const width = title.scrollWidth
  title.style.removeProperty('white-space')
  return width
}

function needsSecondRow(): boolean {
  const bar = header.value
  const actions = bar?.querySelector<HTMLElement>('.admin-bar__actions')
  if (!bar || !actions || actions.querySelector('.record-actions')) return false
  if (fitting.value) return stacked.value
  const style = getComputedStyle(bar)
  const inner = bar.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)
  const gap = Number.parseFloat(style.columnGap) || 0
  const tools = bar.querySelector<HTMLElement>('.admin-bar__tools')
  const inFlow = tools && getComputedStyle(tools).position !== 'absolute' ? gap + tools.offsetWidth : 0
  actions.style.flex = 'none'
  actions.style.width = 'max-content'
  const width = actions.offsetWidth
  actions.style.removeProperty('flex')
  actions.style.removeProperty('width')
  return width > 0 && overflows(naturalTitleWidth() + gap + width + inFlow, inner)
}

function measureTabsRoom() {
  const bar = header.value
  const tabs = bar?.querySelector<HTMLElement>(':scope > .admin-bar__tabs')
  if (!bar || !tabs || !fitting.value || stacked.value) {
    bar?.style.removeProperty('--ui-tabs-room')
    return
  }
  const rtl = getComputedStyle(bar).direction === 'rtl'
  const start = tabs.getBoundingClientRect()
  const after = bar.querySelectorAll<HTMLElement>('.admin-bar__context--end, .admin-bar__actions:not([data-collapsed]) > .admin-bar__secondary, .admin-bar__more, .admin-bar__primary, .admin-bar__tools')
  const distances = Array.from(after, (el) => el.getBoundingClientRect())
    .filter((box) => box.width > 0)
    .map((box) => (rtl ? start.right - box.right : box.left - start.left))
  if (distances.length === 0) bar.style.removeProperty('--ui-tabs-room')
  else bar.style.setProperty('--ui-tabs-room', `${Math.max(0, Math.floor(Math.min(...distances)))}px`)
}

function measure() {
  void nextTick(measureTabsRoom)
  const widest = reserve.value
  const reserved = fitting.value && widest ? Math.max(widest.offsetWidth, primary.value?.offsetWidth ?? 0) : null
  if (reserved === null) header.value?.style.removeProperty('--admin-bar-primary')
  else header.value?.style.setProperty('--admin-bar-primary', `${reserved}px`)
  stacked.value = reserved !== null && needsRows(reserved)
  wrapped.value = needsSecondRow()
  const box = room.value
  const second = secondary.value
  const first = primary.value
  if (!fitting.value || box === null || second === null || first === null) {
    tooWide.value = false
    return
  }
  const gap = Number.parseFloat(getComputedStyle(box).columnGap) || 0
  tooWide.value = overflows(second.offsetWidth + gap + Math.max(first.offsetWidth, reserved ?? 0), box.clientWidth)
}

function disconnect() {
  observer?.disconnect()
  observer = null
  changes?.disconnect()
  changes = null
}

function observe() {
  disconnect()
  const actions = header.value?.querySelector<HTMLElement>('.admin-bar__actions') ?? null
  if (actions) {
    changes = new MutationObserver(measure)
    changes.observe(actions, { childList: true, subtree: true, characterData: true })
  }
  if (typeof ResizeObserver === 'undefined') return
  observer = new ResizeObserver(measure)
  const tools = header.value?.querySelector<HTMLElement>('.admin-bar__tools') ?? null
  for (const el of [header.value, titleElement(), actions, tools, room.value, secondary.value, primary.value, reserve.value]) if (el) observer.observe(el)
}

onMounted(() => {
  measure()
  observe()
})

onUnmounted(disconnect)

const stopFit = watch([fitting, () => props.moreItems?.length, room, secondary, primary, reserve, plain], async () => {
  await nextTick()
  measure()
  observe()
})
onUnmounted(stopFit)
</script>

<template>
  <header class="admin-bar" :class="{ 'admin-bar--tabbed': tabbed }" :data-stacked="stacked || undefined" :data-wrapped="wrapped || undefined" ref="header">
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
      <div v-if="$slots.reserve && fitting" ref="reserve" class="admin-bar__reserve" aria-hidden="true" inert>
        <slot name="reserve" />
      </div>
      <div v-if="$slots.default && tabbed" ref="room" class="admin-bar__actions admin-bar__actions--fit" :data-collapsed="collapsed || undefined">
        <div v-if="$slots.secondary" ref="secondary" class="admin-bar__secondary" :inert="collapsed || undefined" :aria-hidden="collapsed || undefined">
          <slot name="secondary" />
        </div>
        <KestrelUiActionMenu v-if="collapsed" :items="moreItems ?? []" :disabled="moreItems?.every((item) => item.disabled === true)" :label="t('common.moreActions')" trigger-class="ui-button--icon ui-button--icon-sm admin-bar__more" @select="emit('moreSelect', $event)">
          <KestrelUiIcon name="more-horizontal" :size="16" />
        </KestrelUiActionMenu>
        <div ref="primary" class="admin-bar__primary">
          <slot />
        </div>
      </div>
      <div v-else-if="$slots.default" ref="plain" class="admin-bar__actions">
        <slot />
      </div>
      <div class="admin-bar__tools">
        <span class="admin-bar__divider" aria-hidden="true" />
        <KestrelAdminSearchTrigger v-if="isPhone" />
        <KestrelAdminBell />
        <KestrelAdminAccount />
      </div>
    </div>
  </header>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

@mixin one-row-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-content: center;

  .admin-bar__end {
    display: contents;
  }

  .admin-bar__head {
    grid-area: 1 / 1;
    min-width: 0;
  }

  .admin-bar__actions {
    grid-area: 1 / 2;
  }

  .admin-bar__tools {
    grid-area: 1 / 3;
    margin-block: calc(-1 * var(--k-space-2));
  }
}

@mixin second-row {
  grid-area: 2 / 1 / 3 / -1;
  justify-content: flex-start;
  min-width: 0;
  margin-inline: 0;
}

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

      --ui-tabs-cue-end: 0;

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

    &__tools {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
    }

    .admin-bell {
      margin-block: calc(-1 * var(--k-space-2));
    }

    &__divider {
      flex: none;
      width: var(--k-line);
      height: var(--k-space-20);
      margin-inline: var(--k-space-4);
      background: var(--k-border);
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-8);
      min-width: 0;
    }

    &__secondary,
    &__primary {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--k-space-8);
      min-width: 0;
    }

  }

  @media (min-width: 40.0625rem) {
    .admin-bar--tabbed {
      --admin-bar-divider: calc(var(--k-line) + 2 * var(--k-space-4) + var(--k-space-8));
      --admin-bar-reserve: calc(var(--admin-bar-primary, 17.5rem) + var(--k-space-8) + var(--k-h-control-sm) + var(--k-space-8) + var(--admin-bar-divider) + 28px);

      &:has(.admin-bell) {
        --admin-bar-reserve: calc(var(--admin-bar-primary, 17.5rem) + var(--k-space-8) + var(--k-h-control-sm) + var(--k-space-8) + var(--admin-bar-divider) + 28px + var(--k-h-control) + var(--k-space-8));
      }
      display: grid;
      grid-template-columns: auto minmax(0, max-content) minmax(var(--admin-bar-reserve), 1fr);
      align-items: center;
      column-gap: var(--k-space-8);
      block-size: var(--k-h-bar);
      min-block-size: 0;
      padding-block: 0;

      &:not(:has(.admin-bar__actions)) {
        --admin-bar-reserve: calc(var(--admin-bar-divider) + 28px + var(--k-h-control) + var(--k-space-8));
      }

      .admin-bar__head {
        flex-wrap: nowrap;
        white-space: nowrap;
      }

      .admin-bar__tabs {
        align-self: stretch;
        margin-block: 0;
      }

      .admin-bar__end {
        position: relative;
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
        flex-wrap: nowrap;
        flex: 1 1 0;
        align-items: center;
        justify-content: flex-end;
      }

      .admin-bar__secondary,
      .admin-bar__primary {
        flex: 0 0 auto;
        inline-size: max-content;
      }

      .admin-bar__actions--fit[data-collapsed] .admin-bar__secondary {
        position: absolute;
        inset-inline-end: 0;
        opacity: 0;
        pointer-events: none;
      }
    }
  }

  @media (min-width: 40.0625rem) {
    .admin-bar--tabbed[data-stacked] {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-rows: var(--k-h-bar) auto var(--k-h-bar);
      block-size: auto;

      .admin-bar__end {
        display: contents;
      }

      .admin-bar__head {
        grid-area: 1 / 1;
      }

      .admin-bar__tools {
        grid-area: 1 / 2;
      }

      .admin-bar__actions--fit {
        grid-area: 2 / 1 / 3 / 3;
      }

      .admin-bar__tabs {
        grid-area: 3 / 1 / 4 / 3;
      }

      .admin-bar__actions--fit {
        justify-content: flex-start;
      }
    }
  }

  .admin-bar:not(.admin-bar--tabbed):not(:has(.record-actions, .record-title--fit)) {
    @include one-row-head;

    &[data-wrapped] .admin-bar__actions {
      @include second-row;
    }
  }

  @media (min-width: 1000px) and (max-width: 1099px) {
    .admin-bar.admin-bar:has(.record-actions, .record-title--fit) {
      position: relative;
      padding-inline-end: calc(var(--k-space-8) + var(--k-h-control-sm) + var(--k-space-8) + var(--k-h-control) - 2 * var(--k-space-6) + var(--k-space-8));

      .admin-bar__head {
        flex-grow: 1;
      }

      .admin-bar__end,
      .record-actions {
        margin-inline-start: 0;
      }

      .admin-bar__tools {
        position: absolute;
        inset-block-start: calc((var(--k-h-bar) - var(--k-h-control-sm)) / 2);
        inset-inline-end: var(--k-space-8);
      }

      .admin-bell {
        margin-inline: calc(-1 * var(--k-space-6));
      }

      .admin-bar__divider {
        display: none;
      }
    }
  }

  @media (max-width: 999px) {
    .admin-bar.admin-bar:has(.record-actions, .record-title--fit) {
      @include one-row-head;
      align-content: start;

      .admin-bar__actions {
        @include second-row;
      }

      .admin-bar__actions > .record-actions {
        margin-inline-start: 0;
      }
    }
  }

  .admin-bar[data-wrapped] {
    .admin-bar__actions .ui-button--primary,
    .admin-bar__actions :has(> .ui-button--primary) {
      order: -1;
    }

    .admin-bar__actions > .ui-button--ghost {
      order: 1;
    }

    .admin-bar__primary {
      order: -1;
    }
  }

  @media (min-width: 1100px) {
    .admin-bar:has(.record-actions, .record-title--fit) {
      .admin-bar__tools {
        position: relative;
      }

      .admin-bell {
        margin-inline: calc(-1 * var(--k-space-6));
      }

      .admin-bar__divider {
        display: block;
        position: absolute;
        inset-inline-start: calc(-1 * var(--k-space-4));
        margin: 0;
      }
    }
  }

  .admin-bar__reserve {
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: 0;
    display: flex;
    inline-size: max-content;
    opacity: 0;
    pointer-events: none;
  }

  @media (max-width: 40rem) {
    .admin-bar__divider {
      display: none;
    }

    .admin-bar.admin-bar:has(.record-actions, .record-title--fit) .admin-bar__actions {
      margin-inline-end: calc(-1 * var(--k-space-8));
    }

    .admin-bar--tabbed {
      --admin-bar-tools: calc(var(--k-space-8) + 28px + var(--k-space-8) + var(--k-h-control-sm) + var(--k-space-8));
      position: relative;
      padding-inline-end: var(--admin-bar-tools);

      &:has(.admin-bell) {
        --admin-bar-tools: calc(var(--k-space-8) + 28px + var(--k-space-8) + var(--k-h-control-sm) + var(--k-space-8) + var(--k-h-control) + var(--k-space-8));
      }

      .admin-bar__end {
        display: contents;
      }

      .admin-bar__head {
        flex-grow: 1;
      }

      .admin-bar__tools {
        position: absolute;
        inset-block-start: calc((var(--k-h-bar) - var(--k-h-control-sm)) / 2);
        inset-inline-end: var(--k-space-8);
      }

      .admin-bar__end .admin-bar__actions {
        flex: 0 0 auto;
      }

      .admin-bar__actions :has(> .ui-button--primary),
      .admin-bar__primary {
        order: -1;
      }

      &[data-wrapped] .admin-bar__end .admin-bar__actions {
        flex: 1 0 calc(100% + var(--admin-bar-tools));
        max-width: calc(100% + var(--admin-bar-tools));
        justify-content: flex-start;
        margin-inline: 0 calc(-1 * var(--admin-bar-tools));
      }

      .admin-bar__tabs {
        order: 3;
        flex: 1 0 calc(100% + var(--admin-bar-tools));
        max-width: calc(100% + var(--admin-bar-tools));
        margin-block-start: 0;
        margin-inline-end: calc(-1 * var(--admin-bar-tools));
      }
    }
  }
}
</style>
