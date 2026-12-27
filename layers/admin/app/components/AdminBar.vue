<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { MenuItem } from './ui/Menu.vue'
import { overflows } from '../utils/row-fit'
import { nothingToChoose } from '../utils/nothing-to-choose'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useKeptFocus } from '#kestrel-admin/composables/useKeptFocus'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'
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

const MENU_MIN_PX = 160

const stacked = ref(false)
const recordHead = ref(false)
const belowRecordRow = useMediaQuery('(max-width: 999px)')
const pinnedTools = useMediaQuery('(min-width: 1000px) and (max-width: 1099px)')
const actionsBelow = ref(false)

const tabsLast = computed(() => props.tabbed === true && (stacked.value || isPhone.value))
const toolsFirst = computed(
  () =>
    wrapped.value ||
    stacked.value ||
    (recordHead.value && (belowRecordRow.value || (pinnedTools.value && actionsBelow.value))),
)
const primaryFirst = computed(() => wrapped.value || (props.tabbed === true && isPhone.value))
const sections = computed(() =>
  tabsLast.value ? (['head', 'end', 'tabs'] as const) : (['head', 'tabs', 'end'] as const),
)
const endParts = computed(() =>
  toolsFirst.value
    ? (['context', 'tools', 'actions', 'divider'] as const)
    : (['context', 'actions', 'divider', 'tools'] as const),
)
const fitParts = computed(() =>
  primaryFirst.value ? (['primary', 'secondary', 'more'] as const) : (['secondary', 'more', 'primary'] as const),
)
useKeptFocus([tabsLast, toolsFirst, primaryFirst])

function setRoom(element: unknown) {
  room.value = element instanceof HTMLElement ? element : null
}

function setSecondary(element: unknown) {
  secondary.value = element instanceof HTMLElement ? element : null
}

function setPrimary(element: unknown) {
  primary.value = element instanceof HTMLElement ? element : null
}

function setReserve(element: unknown) {
  reserve.value = element instanceof HTMLElement ? element : null
}

function setPlain(element: unknown) {
  plain.value = element instanceof HTMLElement ? element : null
}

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
  const inner =
    bar.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)
  const gap = Number.parseFloat(style.columnGap) || 0
  const control = widthOf('.admin-bar__tools > :last-child')
  return overflows(
    title.scrollWidth + gap + MENU_MIN_PX + gap + control + gap + actions + gap + widthOf('.admin-bar__tools'),
    inner,
  )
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
  const inner =
    bar.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)
  const gap = Number.parseFloat(style.columnGap) || 0
  const tools = bar.querySelector<HTMLElement>('.admin-bar__tools')
  const separator = bar.querySelector('.admin-bar__divider') ? gap + 1 : 0
  const inFlow = tools && getComputedStyle(tools).position !== 'absolute' ? separator + gap + tools.offsetWidth : 0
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
  const after = bar.querySelectorAll<HTMLElement>(
    '.admin-bar__context--end, .admin-bar__actions:not([data-collapsed]) > .admin-bar__secondary, .admin-bar__more, .admin-bar__primary, .admin-bar__tools',
  )
  const distances = Array.from(after, (el) => el.getBoundingClientRect())
    .filter((box) => box.width > 0)
    .map((box) => (rtl ? start.right - box.right : box.left - start.left))
  if (distances.length === 0) bar.style.removeProperty('--ui-tabs-room')
  else bar.style.setProperty('--ui-tabs-room', `${Math.max(0, Math.floor(Math.min(...distances)))}px`)
}

function startsBelow(lower: string, upper: string): boolean {
  const first = header.value?.querySelector(upper)?.getBoundingClientRect()
  const second = header.value?.querySelector(lower)?.getBoundingClientRect()
  return first !== undefined && second !== undefined && first.height > 0 && second.top >= first.bottom
}

function measure() {
  void nextTick(measureTabsRoom)
  recordHead.value = header.value?.querySelector('.record-actions, .record-title--fit') != null
  actionsBelow.value = startsBelow('.admin-bar__actions', '.admin-bar__head')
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
  for (const el of [
    header.value,
    titleElement(),
    actions,
    tools,
    room.value,
    secondary.value,
    primary.value,
    reserve.value,
  ])
    if (el) observer.observe(el)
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
  <header
    class="admin-bar"
    :class="{ 'admin-bar--tabbed': tabbed }"
    :data-stacked="stacked || undefined"
    :data-wrapped="wrapped || undefined"
    ref="header"
  >
    <template v-for="section in sections" :key="section">
      <div v-if="section === 'head'" class="admin-bar__head">
        <slot name="title">
          <h1 v-if="title" class="admin-bar__title">{{ title }}</h1>
        </slot>
        <p v-if="$slots.context && !fitting" class="admin-bar__context"><slot name="context" :end="false" /></p>
      </div>
      <template v-else-if="section === 'tabs'">
        <div v-if="$slots.tabs" class="admin-bar__tabs">
          <slot name="tabs" />
        </div>
      </template>
      <div v-else class="admin-bar__end">
        <template v-for="part in endParts" :key="part">
          <template v-if="part === 'context'">
            <p v-if="$slots.context && fitting" class="admin-bar__context admin-bar__context--end">
              <slot name="context" :end="true" />
            </p>
            <div v-if="$slots.reserve && fitting" :ref="setReserve" class="admin-bar__reserve" aria-hidden="true" inert>
              <slot name="reserve" />
            </div>
          </template>
          <template v-else-if="part === 'actions'">
            <div
              v-if="$slots.default && tabbed"
              :ref="setRoom"
              class="admin-bar__actions admin-bar__actions--fit"
              :data-collapsed="collapsed || undefined"
              :data-primary-first="primaryFirst || undefined"
            >
              <template v-for="fit in fitParts" :key="fit">
                <template v-if="fit === 'secondary'">
                  <div
                    v-if="$slots.secondary"
                    :ref="setSecondary"
                    class="admin-bar__secondary"
                    :inert="collapsed || undefined"
                    :aria-hidden="collapsed || undefined"
                  >
                    <slot name="secondary" />
                  </div>
                </template>
                <template v-else-if="fit === 'more'">
                  <span v-if="collapsed" class="admin-bar__more">
                    <KestrelUiActionMenu
                      size="md"
                      :items="moreItems ?? []"
                      :disabled="nothingToChoose(moreItems)"
                      :label="t('common.moreActions')"
                      @select="emit('moreSelect', $event)"
                    />
                  </span>
                </template>
                <div v-else :ref="setPrimary" class="admin-bar__primary">
                  <slot :primary-first="primaryFirst" />
                </div>
              </template>
            </div>
            <div
              v-else-if="$slots.default"
              :ref="setPlain"
              class="admin-bar__actions"
              :data-primary-first="primaryFirst || undefined"
            >
              <slot :primary-first="primaryFirst" />
            </div>
          </template>
          <template v-else-if="part === 'divider'">
            <KestrelUiSeparator always class="admin-bar__divider" />
          </template>
          <div v-else class="admin-bar__tools">
            <KestrelAdminSearchTrigger v-if="isPhone" />
            <KestrelAdminBell />
            <KestrelAdminAccount />
          </div>
        </template>
      </div>
    </template>
  </header>
</template>

<style lang="scss">
@use '../assets/scss/admin-bar';
</style>
