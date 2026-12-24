<script setup lang="ts">
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'

import DeliveryRetry from './DeliveryRetry.vue'
import EditorStatusDetail from './EditorStatusDetail.vue'
import { givenUpLamp, knownFailure, retryingLamp, withdrawalLamp, type DeliveryLamp, type LiveTone } from '../utils/delivery-lamp'
import { isRetrying } from '../utils/delivery-retry'
import { overdueText } from '../actions/steps/delivery'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useRenderRights } from '../composables/useRenderRights'
import { offersRender, type FailedBlockName, type RepairStep } from '../utils/render-failure'
import { withheldStatus } from '../utils/withheld-messages'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import type { IconName } from '../utils/icons'
import { noticeIcon } from '../utils/notice-icon'
import { savedWhenText } from '../utils/saved-when'
import { useIsPhone, WIDE_HEAD_PX } from '#kestrel-admin/composables/useIsPhone'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'

const props = defineProps<{
  dirty: boolean
  saving?: boolean

  behind?: boolean

  workflow?: Workflow

  status?: string

  stateWord?: string

  deliveryEnabled?: boolean

  delivery?: DeliveryEntry[] | null

  deliveryLoading?: boolean
  redirected?: string | null

  deliveryWait?: 'pending' | 'overdue' | 'retrying' | null

  locale?: string

  collection?: string
  recordId?: string

  repairStep?: RepairStep

  blockName?: FailedBlockName

  publicUrl?: string

  steady?: boolean

  compact?: boolean

  besideSave?: boolean
  reserveWorkingCopy?: boolean

  savedAt?: number | null

  workingCopy?: boolean
  copyInfo?: string
  neverSaved?: boolean

  hideOpen?: boolean

  hideLiveWord?: boolean

  hideLiveBadge?: boolean
}>()
const emit = defineEmits<{ showBlock: [id: string]; retried: [] }>()
const { t } = useT()
const capabilities = useCapabilities()
const { lang, formatDate, formatDateTime } = useAdminFormat()

type Tone = 'amber' | 'green' | 'blue' | 'neutral'
type SaveState = 'saving' | 'unsaved' | 'behind' | 'saved-now' | 'rest'

const toneIcon: Partial<Record<Tone | 'red', IconName>> = { green: noticeIcon.success, red: noticeIcon.error }

const SAVED_FLASH_MS = 4000
const CLOCK_TICK_MS = 30_000

const now = ref(Date.now())
const savedNow = ref(false)
const savedLocally = ref<number | null>(null)
let clock: ReturnType<typeof setInterval> | null = null
let flash: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  clock = setInterval(() => { now.value = Date.now() }, CLOCK_TICK_MS)
})
onUnmounted(() => {
  if (clock !== null) clearInterval(clock)
  if (flash !== null) clearTimeout(flash)
  clock = null
  flash = null
})

const stopSavedWatch = watch(() => props.saving, (saving, was) => {
  if (saving || !was || props.dirty || props.neverSaved) return
  now.value = Date.now()
  savedLocally.value = now.value
  savedNow.value = true
  if (flash !== null) clearTimeout(flash)
  flash = setTimeout(() => { savedNow.value = false }, SAVED_FLASH_MS)
})
onUnmounted(stopSavedWatch)

const storedAt = computed(() => {
  const at = Math.max(props.savedAt ?? 0, savedLocally.value ?? 0)
  return at > 0 ? at : null
})

const phone = useIsPhone()
const narrow = useMediaQuery(`(max-width: ${WIDE_HEAD_PX - 1}px)`)
const narrowHead = useMediaQuery('(max-width: 1099px)')
const short = computed(() => props.compact && (phone.value || narrow.value))

function savedWord(at: number | null, reference: number): string {
  if (at === null || short.value) return t('editorStatus.word.saved')
  return savedWhen(at, reference)
}

const savedWhen = (at: number, reference: number): string => savedWhenText(t, lang.value, formatDate, at, reference)

const saveWords = computed(() => {
  const at = now.value
  const samples = [59 * 60_000, 23 * 3_600_000, 6 * 86_400_000]
  return [...new Set([
    t('editorStatus.word.saving'),
    t('editorStatus.word.unsaved'),
    t('editorStatus.word.behind'),
    t('editorStatus.word.saved'),
    ...(props.workingCopy ? [t('workingCopy.word.saved')] : []),
    ...samples.map((age) => savedWord(at - age, at)),
  ])]
})
const LIVE_WORDS = ['editorStatus.word.loading', 'editorStatus.word.live', 'editorStatus.word.waiting', 'editorStatus.word.notLive'] as const
const pill = computed<{ word: string; detail: string } | null>(() => {
  const workflow = props.workflow
  if (!workflow) return null
  if (props.status === workflow.draft) return { word: t('editorStatus.word.draft'), detail: t('editorStatus.detail.draft') }
  if (workflow.done !== undefined && props.status === workflow.done) return { word: t('editorStatus.word.finished'), detail: t('editorStatus.detail.finished') }
  if (props.status === workflow.live) return { word: t('editorStatus.word.published'), detail: t('editorStatus.detail.published') }
  return props.stateWord === undefined ? null : { word: props.stateWord, detail: t('editorStatus.detail.state') }
})

const save = computed<{ state: SaveState; tone: Tone; word: string; detail: string; when?: string }>(() => {
  if (props.saving) return { state: 'saving', tone: 'amber', word: t('editorStatus.word.saving'), detail: t('editorStatus.detail.saving') }
  if (props.dirty) return { state: 'unsaved', tone: 'amber', word: t('editorStatus.word.unsaved'), detail: t('editorStatus.detail.unsaved') }
  if (props.neverSaved && storedAt.value === null) return { state: 'unsaved', tone: 'amber', word: t('editorStatus.word.unsaved'), detail: t('editorStatus.detail.neverSaved') }
  if (props.behind) return { state: 'behind', tone: 'amber', word: t('editorStatus.word.behind'), detail: t('editorStatus.detail.behind') }
  const detail = deliveryFailed.value ? t('editorStatus.detail.savedOnly') : pill.value?.detail ?? t('editorStatus.detail.saved')
  if (props.workingCopy) return { state: 'rest', tone: 'neutral', word: t('workingCopy.word.saved'), detail: t('workingCopy.detail.saved') }
  if (savedNow.value) return { state: 'saved-now', tone: 'green', word: t('editorStatus.word.saved'), detail }
  const at = storedAt.value
  return { state: 'rest', tone: 'neutral', word: savedWord(at, now.value), detail, ...(short.value && at !== null ? { when: savedWhen(at, now.value) } : {}) }
})

const beside = computed<{ state: SaveState; tone: Tone; word?: string; detail: string; when?: string }>(() => {
  const at = storedAt.value
  const when = at === null ? undefined : savedWhen(at, now.value)
  if (props.behind) return { state: 'behind', tone: 'amber', word: t('editorStatus.word.behind'), detail: t('editorStatus.detail.behind'), when }
  if (props.workingCopy) return { state: 'rest', tone: 'neutral', word: t('workingCopy.word.saved'), detail: t('workingCopy.detail.saved'), when }
  return { state: save.value.state, tone: 'neutral', detail: save.value.detail, when }
})

const UNWORDED_ICONS: Record<LiveTone, IconName> = { blue: 'eye-off', neutral: 'clock', amber: 'rotate-cw', green: 'circle-check', red: 'circle-x' }
const liveIcon = computed<IconName | undefined>(() => {
  const state = live.value
  if (state === null) return undefined
  return state.icon ?? toneIcon[state.tone] ?? (props.hideLiveWord ? UNWORDED_ICONS[state.tone] : undefined)
})

const publishedAtLabel = computed(() => {
  const entry = deliveryEntry.value
  if (!entry?.publishedAt) return ''
  const d = new Date(entry.publishedAt)
  if (Number.isNaN(d.getTime())) return ''
  return t('editorStatus.live.updatedAt', { time: formatDateTime(d.getTime()) })
})

const deliveryEntry = computed<DeliveryEntry | null>(() => props.delivery?.find((d) => d.locale === props.locale) ?? null)
const online = computed(() => deliveryEntry.value?.state === 'live' || (deliveryEntry.value?.state === 'error' && !!deliveryEntry.value.publishedAt))

const rights = useRenderRights(() => ({ collection: props.collection, id: props.recordId, step: props.repairStep ?? 'save' }))
const known = (entry: DeliveryEntry) => knownFailure(t, entry, rights.value, props.blockName)

function withdrawalFailed(entry: DeliveryEntry): boolean {
  if (props.workflow === undefined || props.status === undefined || props.status === props.workflow.live) return false
  if (entry.state === 'draft' || entry.state === 'withheld' || !entry.publishedAt) return false
  const savedAt = props.savedAt ?? null
  return entry.stale && entry.staleError !== null && savedAt !== null && (entry.staleSince ?? 0) >= savedAt
}

const live = computed<DeliveryLamp | null>(() => {
  if (props.deliveryEnabled !== true) return null
  const entry = deliveryEntry.value
  if (props.deliveryWait === 'pending') return { tone: 'amber', word: t('editorStatus.word.waiting'), detail: t('editorStatus.delivery.pending') }
  if (props.deliveryWait === 'overdue') return { tone: 'amber', word: t('editorStatus.word.waiting'), icon: noticeIcon.warning, detail: overdueText(t, capabilities.has('eventsDeliveryStatus')) }
  if (!entry) {
    if (props.deliveryLoading) return { tone: 'neutral', word: t('editorStatus.word.loading'), detail: t('editorStatus.live.unknown') }
    if (!props.delivery) return null
    return props.workflow !== undefined && props.status === props.workflow.live
      ? { tone: 'neutral', word: t('editorStatus.word.notDelivered'), detail: t('editorStatus.delivery.firstPending') }
      : { tone: 'blue', word: t('editorStatus.word.notLive'), detail: t('editorStatus.live.draft') }
  }
  if (withdrawalFailed(entry)) return withdrawalLamp(t, entry, rights.value)
  if (!(entry.state !== 'draft' && props.redirected) && isRetrying(entry)) return retryingLamp(t, entry, known(entry))
  if (entry.withheld !== null && entry.state === 'withheld') {
    const waiting = entry.stale && !entry.staleFailed
    const { failure } = known(entry)
    return { tone: 'amber', ...(waiting ? {} : { icon: noticeIcon.warning }), ...withheldStatus(t, entry, entry.withheld), retry: offersRender(entry, rights.value.retry), ...(failure === undefined ? {} : { failure }) }
  }
  if (entry.state !== 'draft' && props.redirected)
    return { tone: 'amber', word: t('editorStatus.word.redirected'), icon: noticeIcon.warning, detail: t('editorStatus.live.redirected', { path: props.redirected }) }
  if ((entry.state !== 'draft' && entry.staleFailed) || entry.state === 'error') return givenUpLamp(t, entry, known(entry), rights.value)
  if (entry.state === 'draft')
    return { tone: 'blue', word: t('editorStatus.word.notLive'), detail: t('editorStatus.live.draft') }
  if (entry.stale)
    return { tone: 'amber', word: t('editorStatus.word.waiting'), detail: t('editorStatus.delivery.stale') }
  return {
    tone: 'green',
    word: t('editorStatus.word.live'),
    detail: entry.path ? t('editorStatus.live.livePath', { path: entry.path }) : t('editorStatus.live.liveLocal'),
    when: publishedAtLabel.value,
  }
})

const deliveryFailed = computed(() => live.value?.tone === 'red' || deliveryEntry.value?.staleFailed === true)

const liveOpen = ref(false)
const liveButton = useTemplateRef<{ focus: () => void }>('liveButton')
const jumpId = ref<string | null>(null)

function jump(id: string): void {
  jumpId.value = id
  liveOpen.value = false
}

function onLiveClosed(event: Event): void {
  const id = jumpId.value
  if (id === null) return
  jumpId.value = null
  event.preventDefault()
  emit('showBlock', id)
}
</script>

<template>
  <span class="editor-status-group">

    <span class="editor-status-sr" role="status" aria-live="polite">{{ save.detail }}</span>

    <span v-if="besideSave && reserveWorkingCopy && !beside.word" class="editor-status-room" aria-hidden="true" inert>{{ t('workingCopy.word.saved') }}</span>

    <KestrelUiBadge v-if="pill" v-show="!(hideLiveBadge && status === workflow?.live)" class="editor-status-pill" variant="muted">{{ pill.word }}</KestrelUiBadge>

    <KestrelUiPopover v-if="besideSave" side="bottom" align="start">
      <template #trigger>
        <KestrelUiButton variant="bare" class="editor-status" :class="{ 'editor-status--mark': !beside.word }" :data-state="beside.state" :data-tone="beside.tone" :aria-label="`${beside.word ?? t('editorStatus.details')} — ${beside.detail}`">
          <span v-if="beside.state === 'behind'" class="editor-status__dot" aria-hidden="true" />
          <span v-if="beside.word" class="editor-status__word">{{ beside.word }}</span>
          <KestrelUiIcon v-else name="clock" :size="14" class="editor-status__mark" />
        </KestrelUiButton>
      </template>
      <EditorStatusDetail :detail="beside.detail" :when="beside.when" />
    </KestrelUiPopover>

    <KestrelUiPopover v-else side="bottom" align="start">
      <template #trigger>
        <KestrelUiButton variant="bare" class="editor-status" :class="{ 'editor-status--steady': steady }" :data-state="save.state" :data-tone="save.tone" :aria-busy="saving || undefined" :aria-label="save.when ? `${save.when} — ${save.detail}` : `${save.word} — ${save.detail}`">
          <span :class="steady ? 'editor-status__slot' : 'editor-status__inline'">
            <KestrelUiMark v-if="save.state === 'saving'" :size="14" busy class="editor-status__mark" />
            <KestrelUiIcon v-else-if="save.state === 'saved-now'" :name="noticeIcon.success" :size="14" class="editor-status__mark" />
            <span v-else-if="save.state === 'unsaved' || save.state === 'behind'" class="editor-status__dot" aria-hidden="true" />
          </span>
          <span v-if="steady" class="editor-status__word editor-status__overlap">
            <span>{{ save.word }}</span>
            <span v-for="word in saveWords" :key="word" class="editor-status__ghost" aria-hidden="true">{{ word }}</span>
          </span>
          <span v-else class="editor-status__word">{{ save.word }}</span>
        </KestrelUiButton>
      </template>
      <EditorStatusDetail :detail="save.detail" :when="save.when" />
    </KestrelUiPopover>

    <span v-if="live || copyInfo" class="editor-status-live-room">
      <span class="editor-status-live-room__shown">
        <KestrelUiPopover v-if="live" v-model:open="liveOpen" side="bottom" align="start" :tooltip="hideLiveWord ? live.word : ''" @close-auto-focus="onLiveClosed">
          <template #trigger>
            <KestrelUiButton ref="liveButton" variant="bare" class="editor-status-live" :data-tone="live.tone" :aria-label="`${live.word} — ${live.detail}`">
              <span :class="steady && !narrowHead ? 'editor-status__slot' : 'editor-status__inline'">
                <KestrelUiIcon v-if="liveIcon" :name="liveIcon" :size="14" class="editor-status-live__mark" />
                <span v-else class="editor-status-live__dot" aria-hidden="true" />
              </span>
              <span v-if="!hideLiveWord" class="editor-status-live__word">{{ live.word }}</span>
            </KestrelUiButton>
          </template>
          <EditorStatusDetail :detail="live.detail" :when="live.when" :cause="live.cause" :note="live.note" :fix="live.fix" :reference="live.reference" :failure="live.failure" @jump="jump">
            <DeliveryRetry v-if="live.retry && collection && recordId" :collection="collection" :record-id="recordId" @retried="emit('retried')" @focus-lost="liveButton?.focus()" />
          </EditorStatusDetail>
        </KestrelUiPopover>
        <KestrelUiFieldHelp v-if="copyInfo" :name="t('workingCopy.badge')" side="bottom">{{ copyInfo }}</KestrelUiFieldHelp>
      </span>
      <template v-if="live && steady && !narrowHead && !hideLiveWord">
        <span v-for="key in LIVE_WORDS" :key="key" class="editor-status-live-room__ghost" aria-hidden="true">
          <span class="editor-status__slot" />
          <span class="editor-status-live-room__word">{{ t(key) }}</span>
          <span v-if="copyInfo" class="editor-status-live-room__info" />
        </span>
      </template>
    </span>

    <a v-if="online && publicUrl" v-show="!hideOpen" class="editor-status-open" :href="publicUrl" target="_blank" rel="noopener">
      <KestrelUiIcon name="globe" :size="14" />
      <span>{{ t('editorStatus.openPage') }}</span>
    </a>
  </span>
</template>

<style scoped lang="scss">
@use '../assets/scss/mixins';

.editor-status-group {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-8);
}

@media (max-width: 40rem) {
  .editor-status-group {
    gap: var(--k-space-4);
  }
}

.editor-status-sr {
  @include mixins.sr-only;
}

.editor-status-room {
  margin-inline-end: calc(-1 * var(--k-h-target-min));
  font-size: var(--k-text-sm);
  font-weight: var(--k-weight-medium);
  line-height: var(--k-leading-sm);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
}

.editor-status,
.editor-status-live {
  --_mark: var(--k-text-muted);
  --_text: var(--k-text-muted);
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-6);
  min-block-size: var(--k-h-target-min);
  padding: 0 var(--k-space-4);
  border-radius: var(--k-radius-sm);

  @include mixins.hover {
    background: var(--k-bg-subtle);
  }
  &:active {
    background: var(--k-bg-active);
  }

  &__dot {
    inline-size: var(--k-space-6);
    block-size: var(--k-space-6);
    border-radius: var(--k-radius-full);
    background: var(--_mark);
    flex: none;
  }
  &__mark {
    color: var(--_mark);
  }
  &__word {
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-sm);
    color: var(--_text);
    white-space: nowrap;
  }
  &--mark {
    justify-content: center;
    min-inline-size: var(--k-h-target-min);
  }
  &__overlap {
    display: inline-grid;

    > * {
      grid-area: 1 / 1;
    }
  }
  &__inline {
    display: contents;
  }
  &__slot {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    inline-size: var(--k-icon-md);
  }
  &__ghost {
    block-size: 0;
    overflow: hidden;
  }


  &[data-tone='amber'] {
    --_mark: var(--k-warning-icon);
    --_text: var(--k-warning-text);
  }
  &[data-tone='green'] {
    --_mark: var(--k-success);
    --_text: var(--k-success-text);
  }
  &[data-tone='blue'] {
    --_mark: var(--k-info);
    --_text: var(--k-info-text);
  }
  &[data-tone='red'] {
    --_mark: var(--k-danger);
    --_text: var(--k-danger-text);
  }
  &[aria-busy='true'] {
    --_mark: var(--k-accent);
    --_text: var(--k-text);
  }

  &:focus-visible {
    outline-offset: var(--k-focus-offset);
  }
}

@media (max-width: 342px) {
  .editor-status-pill {
    padding-inline: var(--k-space-4);
  }
}

@media (max-width: 40rem) {
  .editor-status.editor-status--steady {
    gap: var(--k-space-4);
    padding-inline: var(--k-space-2);

    .editor-status__slot {
      inline-size: 14px;
    }
  }
}

@media (max-width: 40rem) {
  .editor-status-live {
    gap: var(--k-space-4);
  }
}

.editor-status-live-room {
  display: inline-grid;
  justify-items: start;

  &__shown {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
  }
  &__ghost {
    display: flex;
    gap: var(--k-space-6);
    block-size: 0;
    padding-inline: var(--k-space-4);
    overflow: hidden;
  }
  &__word {
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-sm);
    white-space: nowrap;
  }
  &__info {
    flex: none;
    inline-size: calc(var(--k-h-target-min) - var(--k-space-2));
  }
}

.editor-status-open {
  display: inline-flex;
  align-items: center;
  gap: var(--k-space-4);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  color: var(--k-text-secondary);
  text-decoration: none;
  border-radius: var(--k-radius-sm);

  @include mixins.hover {
    color: var(--k-text);
  }

  @media (max-width: 40rem) {
    position: relative;
    justify-content: center;
    min-inline-size: var(--k-h-target-min);
    min-block-size: var(--k-h-target-min);

    span {
      @include mixins.sr-only;
    }
  }
}
</style>
