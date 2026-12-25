<script setup lang="ts" generic="T extends TabListItem">
import { overflowName } from '../../utils/tab-list'
import { DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem } from 'reka-ui'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { TabListItem } from '../../utils/tab-list'
import { hiddenFromRow } from '../../utils/row-fit'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{
  tabs: readonly T[]
  modelValue: string
  idPrefix: string
  label: string
  orientation?: 'horizontal' | 'vertical'
  variant?: 'segmented' | 'tiles'
  overflow?: 'scroll' | 'menu'
}>(), { orientation: 'horizontal', variant: 'segmented', overflow: 'scroll' })

defineOptions({ inheritAttrs: false })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
defineSlots<{ tab?: (scope: { tab: T, selected: boolean }) => unknown }>()

const { t } = useT()
const { target: portalTarget } = useAdminPortal()
const isPhone = useIsPhone()
const menuMode = computed(() => props.overflow === 'menu' && props.orientation === 'horizontal' && !isPhone.value)

const NEXT = new Set(['ArrowRight'])
const PREVIOUS = new Set(['ArrowLeft'])
const NEXT_VERTICAL = new Set(['ArrowRight', 'ArrowDown'])
const PREVIOUS_VERTICAL = new Set(['ArrowLeft', 'ArrowUp'])

function select(id: string) {
  if (id !== props.modelValue) emit('update:modelValue', id)
}

function selectFromMenu(value: unknown) {
  if (typeof value === 'string') select(value)
}

async function focusTab(id: string) {
  select(id)
  await nextTick()
  document.getElementById(`${props.idPrefix}-tab-${id}`)?.focus()
}

function revealFocused(event: FocusEvent) {
  if (props.orientation === 'vertical') return
  const target = event.target
  if (target instanceof HTMLElement && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

type CueMark = { tone: 'warning' | 'danger', text: string }
const frame = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
const hidden = ref<readonly string[]>([])
const moreOffset = ref(0)
const hiddenSet = computed(() => new Set(menuMode.value ? hidden.value : []))
const bare = computed(() => menuMode.value && props.tabs.length > 0 && hiddenSet.value.size === props.tabs.length)
const overflowTabs = computed(() => props.tabs.filter((tab) => hiddenSet.value.has(tab.id)))
const selectedHidden = computed(() => hiddenSet.value.has(props.modelValue))
const selectedLabel = computed(() => props.tabs.find((tab) => tab.id === props.modelValue)?.label ?? '')
const selectedInMenu = computed(() => overflowTabs.value.find((tab) => tab.id === props.modelValue))
const markedInMenu = computed(() => overflowTabs.value.filter((tab) => tab.mark !== undefined && tab.id !== props.modelValue))
const markedTone = computed(() => (markedInMenu.value.some((tab) => tab.markTone === 'danger') ? 'danger' : 'warning'))
const anyMarked = computed(() => props.tabs.some((tab) => tab.mark !== undefined))
const cueMarks = ref<{ start?: CueMark, end?: CueMark }>({})
const tabbableId = computed(() => {
  if (!selectedHidden.value) return props.modelValue
  return props.tabs.find((tab) => !hiddenSet.value.has(tab.id))?.id ?? props.modelValue
})
const fadeStart = ref(false)
const fadeEnd = ref(false)
let resizeObserver: ResizeObserver | null = null

function updateFade() {
  const el = list.value
  if (!el || props.orientation === 'vertical' || menuMode.value) {
    fadeStart.value = false
    fadeEnd.value = false
    cueMarks.value = {}
    return
  }
  const offset = Math.abs(el.scrollLeft)
  fadeStart.value = offset > 1
  fadeEnd.value = offset + el.clientWidth < el.scrollWidth - 1
  cueMarks.value = marksOutOfView(el)
}

function marksOutOfView(el: HTMLElement): { start?: CueMark, end?: CueMark } {
  const found: { start?: CueMark, end?: CueMark } = {}
  const items = el.querySelectorAll<HTMLElement>('.ui-tabs__mark')
  if (items.length === 0) return found
  const style = getComputedStyle(el)
  const rtl = style.direction === 'rtl'
  const frame = el.getBoundingClientRect()
  const cue = (Number.parseFloat(style.scrollPaddingLeft) || 0) / 2
  for (const item of items) {
    const box = item.getBoundingClientRect()
    const before = rtl ? box.right > frame.right - cue : box.left < frame.left + cue
    const after = rtl ? box.left < frame.left + cue : box.right > frame.right - cue
    const side = fadeStart.value && before ? 'start' : fadeEnd.value && after ? 'end' : undefined
    if (side === undefined || found[side]?.tone === 'danger') continue
    const id = item.closest<HTMLElement>('[data-tab]')?.dataset.tab
    const tab = props.tabs.find((entry) => entry.id === id)
    if (tab?.mark !== undefined) found[side] = { tone: tab.markTone ?? 'warning', text: tab.mark }
  }
  return found
}

function fit() {
  const row = frame.value
  const el = list.value
  if (!menuMode.value || !row || !el) {
    if (hidden.value.length > 0) hidden.value = []
    return
  }
  const rtl = getComputedStyle(el).direction === 'rtl'
  const listBox = el.getBoundingClientRect()
  const extent = (item: HTMLElement) => {
    const box = item.getBoundingClientRect()
    return rtl ? listBox.right - box.left : box.right - listBox.left
  }
  const boxes = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'), (item) => ({ id: item.dataset.tab ?? '', right: extent(item) }))
  const next = hiddenForMenu(row, el, boxes)
  if (next.join('\n') !== hidden.value.join('\n')) hidden.value = next
  const shown = boxes.filter((box) => !next.includes(box.id))
  moreOffset.value = shown.length > 0 ? shown[shown.length - 1]!.right : 0
}

function hiddenForMenu(row: HTMLElement, el: HTMLElement, boxes: { id: string, right: number }[]): string[] {
  const trigger = row.querySelector<HTMLElement>('.ui-tabs__more')
  const face = trigger?.querySelector<HTMLElement>('.ui-tabs__more-face')
  const reserve = trigger?.querySelector<HTMLElement>('.ui-tabs__more-reserve')
  if (!trigger || !face || !reserve) return hiddenFromRow(boxes, row.clientWidth, 0)
  const margin = Number.parseFloat(getComputedStyle(trigger).marginInlineStart) || 0
  const chrome = margin + trigger.offsetWidth - face.offsetWidth
  const icon = Number.parseFloat(getComputedStyle(reserve).paddingInlineEnd) || 0
  const nameWidths = new Map(Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'), (item) => [item.dataset.tab ?? '', (item.querySelector<HTMLElement>('.ui-tabs__label')?.offsetWidth ?? 0) + markWidth(item)]))
  let content = Math.max(reserve.offsetWidth, reserve.scrollWidth)
  let next = hiddenFromRow(boxes, row.clientWidth, chrome + content)
  for (;;) {
    const widest = Math.max(content, ...next.map((id) => (nameWidths.get(id) ?? 0) + icon))
    if (widest <= content) return next
    content = widest
    next = hiddenFromRow(boxes, row.clientWidth, chrome + content)
  }
}

function markWidth(item: HTMLElement): number {
  const mark = item.querySelector<HTMLElement>('.ui-tabs__mark')
  if (!mark) return 0
  return mark.offsetWidth + (Number.parseFloat(getComputedStyle(item).columnGap) || 0)
}

function prefersReducedMotion(): boolean {
  return import.meta.client && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

function revealSelected(behavior: ScrollBehavior = 'auto') {
  const el = list.value
  if (!el || props.orientation === 'vertical' || menuMode.value) return
  const tab = document.getElementById(`${props.idPrefix}-tab-${props.modelValue}`)
  if (!tab || !el.contains(tab)) return
  const style = getComputedStyle(el)
  const frame = el.getBoundingClientRect()
  const box = tab.getBoundingClientRect()
  const room = Math.max(0, (frame.width - box.width) / 2)
  const padLeft = Math.min(Number.parseFloat(style.scrollPaddingLeft) || 0, room)
  const padRight = Math.min(Number.parseFloat(style.scrollPaddingRight) || 0, room)
  let delta = 0
  if (box.left < frame.left + padLeft) delta = box.left - frame.left - padLeft
  else if (box.right > frame.right - padRight) delta = box.right - frame.right + padRight
  if (delta === 0) return
  if (typeof el.scrollBy === 'function') el.scrollBy({ left: delta, behavior: prefersReducedMotion() ? 'auto' : behavior })
  else el.scrollLeft += delta
}

function observe() {
  resizeObserver?.disconnect()
  if (typeof ResizeObserver === 'undefined' || !list.value) return
  resizeObserver = new ResizeObserver(() => {
    updateFade()
    fit()
    revealSelected()
  })
  resizeObserver.observe(list.value)
  for (const item of list.value.querySelectorAll('[role="tab"]')) resizeObserver.observe(item)
  if (menuMode.value && frame.value) resizeObserver.observe(frame.value)
}

onMounted(() => {
  revealSelected()
  updateFade()
  fit()
  list.value?.addEventListener('scroll', updateFade, { passive: true })
  observe()
  if (import.meta.client) {
    void document.fonts?.ready.then(() => {
      fit()
      revealSelected()
    })
  }
})

onUnmounted(() => {
  list.value?.removeEventListener('scroll', updateFade)
  resizeObserver?.disconnect()
  resizeObserver = null
})

const stopWatch = watch(() => [props.tabs, props.orientation, menuMode.value], async () => {
  await nextTick()
  updateFade()
  fit()
  observe()
  revealSelected()
})
const stopReveal = watch(() => props.modelValue, () => { void nextTick(() => revealSelected('smooth')) })
onUnmounted(() => {
  stopWatch()
  stopReveal()
})

function page(direction: 1 | -1) {
  const el = list.value
  if (!el) return
  const reduce = prefersReducedMotion()
  const rtl = getComputedStyle(el).direction === 'rtl' ? -1 : 1
  el.scrollBy({ left: direction * rtl * el.clientWidth * 0.75, behavior: reduce ? 'auto' : 'smooth' })
}

function onKeydown(event: KeyboardEvent) {
  const ids = props.tabs.map((tab) => tab.id).filter((id) => !hiddenSet.value.has(id))
  const focused = event.target instanceof HTMLElement ? event.target.dataset.tab : undefined
  const index = ids.indexOf(focused ?? props.modelValue)
  if (index < 0) return
  const vertical = props.orientation === 'vertical'
  const next = (vertical ? NEXT_VERTICAL : NEXT).has(event.key)
    ? ids[(index + 1) % ids.length]
    : (vertical ? PREVIOUS_VERTICAL : PREVIOUS).has(event.key)
      ? ids[(index - 1 + ids.length) % ids.length]
      : event.key === 'Home'
        ? ids[0]
        : event.key === 'End'
          ? ids[ids.length - 1]
          : undefined
  if (next === undefined) return
  event.preventDefault()
  void focusTab(next)
}
</script>

<script lang="ts">
export type { TabListItem } from '../../utils/tab-list'
</script>

<template>
  <div ref="frame" class="ui-tabs-frame" :data-orientation="orientation" :data-overflow="menuMode ? 'menu' : undefined" :data-bare="bare || undefined">
    <div
      ref="list"
      v-bind="$attrs"
      class="ui-tabs"
      :class="`ui-tabs--${variant}`"
      role="tablist"
      :aria-label="label"
      :aria-orientation="orientation === 'vertical' ? 'vertical' : undefined"
      :data-orientation="orientation"
      :data-fade-start="fadeStart || undefined"
      :data-fade-end="fadeEnd || undefined"
      @keydown="onKeydown"
      @focusin="revealFocused"
    >
      <KestrelUiButton
        v-for="tab in tabs"
        :id="`${idPrefix}-tab-${tab.id}`"
        :key="tab.id"
        variant="bare"
        role="tab"
        class="ui-tabs__item"
        :data-tab="tab.id"
        :data-overflow="hiddenSet.has(tab.id) || undefined"
        :inert="hiddenSet.has(tab.id) || undefined"
        :aria-hidden="hiddenSet.has(tab.id) || undefined"
        :aria-selected="tab.id === modelValue"
        :aria-controls="`${idPrefix}-panel-${tab.id}`"
        :tabindex="tab.id === tabbableId ? 0 : -1"
        :data-state="tab.id === modelValue ? 'on' : 'off'"
        @click="select(tab.id)"
      >
        <span v-if="menuMode" class="ui-tabs__label" :data-label="tab.label"><slot name="tab" :tab="tab" :selected="tab.id === modelValue">{{ tab.label }}</slot></span>
        <slot v-else name="tab" :tab="tab" :selected="tab.id === modelValue"><span class="ui-tabs__text">{{ tab.label }}</span></slot>
        <KestrelUiBadge v-if="tab.mark" :variant="tab.markTone ?? 'warning'" wordless class="ui-tabs__mark">{{ tab.mark }}</KestrelUiBadge>
      </KestrelUiButton>
    </div>
    <DropdownMenuRoot v-if="menuMode">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          class="ui-tabs__more"
          :data-idle="overflowTabs.length === 0 || undefined"
          :data-current="selectedHidden || undefined"
          :data-mark="anyMarked || undefined"
          :aria-label="overflowName(t('tabs.more'), selectedInMenu, markedInMenu)"
          :inert="overflowTabs.length === 0 || undefined"
          :aria-hidden="overflowTabs.length === 0 || undefined"
          :style="{ insetInlineStart: `${moreOffset}px` }"
        >
          <span class="ui-tabs__more-face">
            <span class="ui-tabs__more-fit">
              <span class="ui-tabs__more-label">{{ selectedHidden ? selectedLabel : t('tabs.more') }}</span>
              <KestrelUiBadge v-if="selectedInMenu?.mark" :variant="selectedInMenu.markTone ?? 'warning'" wordless class="ui-tabs__mark ui-tabs__more-own" aria-hidden="true">{{ selectedInMenu.mark }}</KestrelUiBadge>
              <KestrelUiIcon name="chevron-down" :size="16" />
              <KestrelUiBadge v-if="markedInMenu.length > 0" :variant="markedTone" class="ui-tabs__more-count" aria-hidden="true">{{ markedInMenu.length }}</KestrelUiBadge>
            </span>
          </span>
          <span class="ui-tabs__more-reserve" aria-hidden="true">{{ t('tabs.more') }}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal :to="portalTarget">
        <DropdownMenuContent class="ui-menu" align="end" :side-offset="4" :collision-padding="8">
          <DropdownMenuRadioGroup :model-value="modelValue" @update:model-value="selectFromMenu">
            <DropdownMenuRadioItem v-for="tab in overflowTabs" :key="tab.id" :value="tab.id" class="ui-menu__item ui-menu__item--choice">
              <span>{{ tab.label }}</span>
              <KestrelUiBadge v-if="tab.mark" :variant="tab.markTone ?? 'warning'" wordless class="ui-tabs__mark">{{ tab.mark }}</KestrelUiBadge>
              <span class="ui-menu__tick" aria-hidden="true"><KestrelUiIcon v-if="tab.id === modelValue" name="check" :size="16" /></span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <button v-if="fadeStart" type="button" class="ui-tabs-frame__cue ui-tabs-frame__cue--start" tabindex="-1" :data-mark="cueMarks.start !== undefined || undefined" aria-hidden="true" @click="page(-1)">
      <KestrelUiIcon name="chevron-left" :size="16" />
      <KestrelUiBadge v-if="cueMarks.start" :variant="cueMarks.start.tone" wordless>{{ cueMarks.start.text }}</KestrelUiBadge>
    </button>
    <button v-if="fadeEnd" type="button" class="ui-tabs-frame__cue ui-tabs-frame__cue--end" tabindex="-1" :data-mark="cueMarks.end !== undefined || undefined" aria-hidden="true" @click="page(1)">
      <KestrelUiBadge v-if="cueMarks.end" :variant="cueMarks.end.tone" wordless>{{ cueMarks.end.text }}</KestrelUiBadge>
      <KestrelUiIcon name="chevron-right" :size="16" />
    </button>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

@mixin segmented-tab {
  @include mixins.focus-ring;

  display: inline-flex;
  flex: 0 0 auto;
  white-space: nowrap;
  align-items: center;
  justify-content: center;
  gap: var(--k-space-4);
  min-block-size: var(--k-h-nav);
  padding: 0 var(--k-space-10);
  border: 0;
  border-block-end: var(--k-line-strong) solid transparent;
  background: transparent;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
  transition: color var(--k-duration) var(--k-ease);

  @include mixins.hover {
    color: var(--k-text);
  }

  &[data-state='on'] {
    border-block-end-color: var(--k-accent);
    color: var(--k-text);
    font-weight: var(--k-weight-semibold);
  }
}

#{$root} .ui-tabs-frame {
  position: relative;
  display: flex;
  min-inline-size: 0;
  max-inline-size: 100%;

  > .ui-tabs {
    flex: 1 1 auto;
    min-inline-size: 0;
    scroll-padding-inline: calc(var(--k-h-target-min) + var(--k-space-24));
  }

  &[data-orientation='vertical'] {
    display: block;
  }

  &__cue {
    @include mixins.focus-ring;

    position: absolute;
    inset-block: 0 var(--ui-tabs-cue-end, var(--k-line));
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--k-h-target-min);
    padding: 0;
    border: 0;
    --_cue-bg: var(--ui-tabs-cue-bg, var(--k-bg-surface));
    --_cue-fade: var(--k-space-24);
    background: var(--_cue-bg);
    color: var(--k-text-secondary);
    cursor: pointer;

    @include mixins.hover {
      color: var(--k-text);
    }

    &[data-mark] {
      gap: var(--k-space-4);
      inline-size: auto;
      padding-inline: var(--k-space-4);
    }

    &::after {
      content: '';
      position: absolute;
      inset-block: 0;
      inline-size: var(--_cue-fade);
      pointer-events: none;
    }

    &--start {
      inset-inline-start: 0;

      &::after {
        inset-inline-start: 100%;
        background: linear-gradient(to right, var(--_cue-bg) 40%, transparent);
      }

      &:dir(rtl)::after {
        background: linear-gradient(to left, var(--_cue-bg) 40%, transparent);
      }
    }

    &--end {
      inset-inline-end: 0;

      &::after {
        inset-inline-end: 100%;
        background: linear-gradient(to left, var(--_cue-bg) 40%, transparent);
      }

      &:dir(rtl)::after {
        background: linear-gradient(to right, var(--_cue-bg) 40%, transparent);
      }
    }

    &:dir(rtl) > * {
      transform: scaleX(-1);
    }
  }
}

#{$root} .ui-tabs-frame[data-overflow='menu'] {
  align-items: stretch;

  > .ui-tabs {
    position: relative;
    overflow: hidden;
    scroll-padding-inline: 0;
  }

  .ui-tabs__item[data-overflow] {
    opacity: 0;
    pointer-events: none;
  }

  .ui-tabs__label {
    display: inline-block;

    &::after {
      content: attr(data-label);
      content: attr(data-label) / '';
      display: block;
      block-size: 0;
      overflow: hidden;
      font-weight: var(--k-weight-semibold);
      pointer-events: none;
      user-select: none;
    }
  }

  .ui-tabs__more {
    @include segmented-tab;

    --_pad: var(--k-space-10);
    position: absolute;
    inset-block: 0;

    &[data-current],
    &[data-state='open'] {
      color: var(--k-text);
    }

    &[data-current] {
      font-weight: var(--k-weight-semibold);

      .ui-tabs__more-fit::after {
        content: '';
        position: absolute;
        inset-inline: calc(-1 * var(--_pad));
        inset-block-end: calc(-1 * var(--k-line-strong));
        block-size: var(--k-line-strong);
        background: var(--k-accent);
      }
    }

    &[data-idle] {
      opacity: 0;
      pointer-events: none;
    }
  }

  .ui-tabs__more {
    display: inline-grid;
    align-items: stretch;
    grid-template-columns: minmax(0, auto);
    justify-content: start;

    > * {
      grid-area: 1 / 1;
    }
  }

  .ui-tabs__more-face {
    display: flex;
    align-items: stretch;
    min-inline-size: 0;
  }

  .ui-tabs__more-fit {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--k-space-4);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .ui-tabs__more-label {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ui-tabs__more-reserve {
    justify-self: start;
    font-weight: var(--k-weight-medium);
    block-size: 0;
    overflow: hidden;
    padding-inline-end: calc(var(--k-icon-md) + var(--k-space-4));
    opacity: 0;
    white-space: nowrap;
  }

  .ui-tabs__more[data-mark] .ui-tabs__more-reserve {
    padding-inline-end: calc(var(--k-icon-md) + var(--k-space-40) + var(--k-space-12));
  }
}

#{$root} .ui-menu__item .ui-tabs__mark {
  margin-inline-start: auto;

  + .ui-menu__tick {
    margin-inline-start: 0;
  }
}

#{$root} .ui-tabs-frame[data-overflow='menu'][data-bare] .ui-tabs__more {
  --_room: calc(var(--ui-tabs-room, 100vw) - var(--k-space-4));
  inline-size: max-content;
  max-inline-size: var(--_room);
  min-inline-size: 0;
  --_pad: clamp(0px, calc((var(--_room) - var(--k-icon-md)) / 2), var(--k-space-10));
  padding-inline: var(--_pad);
  overflow-x: clip;
}

#{$root} .ui-tabs--segmented {
  display: flex;
  flex-wrap: nowrap;
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
  border-block-end: var(--k-line) solid var(--k-border);

  &[data-orientation='vertical'] {
    flex-direction: column;
    overflow: visible;
    gap: 0;
    border-block-end: 0;
    border-inline-start: var(--k-line) solid var(--k-border);
  }
}

#{$root} .ui-tabs--segmented .ui-tabs__item {
  @include segmented-tab;
}

#{$root} .ui-tabs-frame:not([data-overflow='menu']) > .ui-tabs--segmented[data-orientation='horizontal'] .ui-tabs__item {
  max-inline-size: calc(100% - 2 * var(--k-h-target-min));
}

#{$root} .ui-tabs__text {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

#{$root} .ui-tabs--segmented[data-orientation='vertical'] .ui-tabs__item {
  justify-content: flex-start;
  white-space: normal;
  margin-block-end: 0;
  margin-inline-start: calc(-1 * var(--k-line));
  border-block-end: 0;
  border-inline-start: var(--k-line-strong) solid transparent;

  &[data-state='on'] {
    border-inline-start-color: var(--k-accent);
  }
}

#{$root} .ui-tabs--tiles {
  display: grid;
  gap: var(--k-space-6);

  &[data-orientation='vertical'] {
    grid-template-columns: minmax(0, 1fr);
  }

  &[data-orientation='horizontal'] {
    grid-auto-flow: column;
    grid-auto-columns: var(--ui-tabs-tile-width, minmax(8rem, 9rem));
    padding: var(--k-space-4);
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
  }
}

#{$root} .ui-tabs--tiles .ui-tabs__item {
  @include mixins.focus-ring;

  position: relative;
  display: block;
  width: 100%;
  min-width: 0;
  padding: var(--k-space-6);
  border: var(--k-line) solid var(--k-border);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  color: var(--k-text);
  font: inherit;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  letter-spacing: normal;
  text-align: start;
  text-transform: none;
  cursor: pointer;
  transition:
    background-color var(--k-duration) var(--k-ease),
    border-color var(--k-duration) var(--k-ease);

  @include mixins.hover {
    background: var(--k-bg-subtle);
  }

  &:focus-visible {
    outline-offset: calc(-3 * var(--k-focus-width));
  }

  &:active {
    background: var(--k-bg-active);
  }

  &[data-state='on'] {
    border-color: var(--k-accent);
    background: var(--k-accent-tint);
    box-shadow: inset 0 0 0 var(--k-line) var(--k-accent);
    font-weight: var(--k-weight-semibold);

    @include mixins.hover {
      background: var(--k-accent-tint-hover);
    }

    &:active {
      background: var(--k-accent-tint-active);
    }
  }
}
</style>
