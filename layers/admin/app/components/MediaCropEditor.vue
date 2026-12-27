<script setup lang="ts">
import { computed, nextTick, onUnmounted, provide, reactive, ref, toRef, useId, watch } from 'vue'
import { heldNumbersKey } from '../composables/useHeldNumbers'
import type { MediaItem, MediaRect } from '#kestrel-admin/types/api'
import { useCropRendering, type CropRenderingOutcome } from '../composables/useCropRendering'
import { useMediaCropEditor } from '../composables/useMediaCropEditor'
import { framingVersionUnknownText } from '../utils/media-meta'
import { FOCUS_TILE, cropSource, initialTile, ratiosFirst, tileId } from '../utils/media-crop'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import { canRetryVariants } from '#kestrel-admin/utils/variant-state'
import { plainText } from '#kestrel-admin/utils/display-text'
import { currentQuestion, useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { cropQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'

const props = withDefaults(
  defineProps<{ open: boolean; item: MediaItem | null; sizes?: readonly string[]; first?: readonly string[] }>(),
  { sizes: () => [], first: () => [] },
)
const emit = defineEmits<{ 'update:open': [boolean]; saved: [MediaItem] }>()
const { t } = useT()
const toast = useToast()
const capabilities = useCapabilities()
const { seesMediaField } = useSeenFields()
const idPrefix = `media-crop-${useId()}`
const lockId = `${idPrefix}-locked`
const root = ref<HTMLElement | null>(null)
const editor = useMediaCropEditor(toRef(props, 'item'), toRef(props, 'open'))
const {
  question,
  current,
  draft,
  dirty,
  busy,
  error,
  errorTone,
  usage,
  width,
  height,
  measureFailed,
  ratios,
  usages,
  sizes: cropSizes,
  misses,
} = editor

const shownRatios = computed(() => ratiosFirst(ratios.value, props.first))
const selected = ref(FOCUS_TILE)
const status = ref('')
const pending = ref(false)
const unread = reactive(new Map<string, string>())
const shownTile = () =>
  ratios.value.some((candidate) => candidate.key === selected.value) ? selected.value : FOCUS_TILE
provide(heldNumbersKey, { tile: shownTile, texts: unread })
const hasCover = computed(() => ratios.value.length > 0)
const measured = computed(() => width.value > 0 && height.value > 0)
const measuringStatus = ref<HTMLElement | null>(null)
const ratio = computed(() => ratios.value.find((candidate) => candidate.key === selected.value) ?? null)
const src = computed(() => {
  return (current.value ? cropSource(current.value) : null) ?? (props.item ? cropSource(props.item) : null) ?? ''
})
const versionUnknown = computed(() => !seesMediaField('framing'))
const saving = ref(false)
const rendering = useCropRendering(onRendered)
const asking = computed(() => question.value !== null)
const questionShown = computed(() => (currentQuestion() === null ? question.value : null))
const waiting = computed(() => !asking.value && (saving.value || busy.value || rendering.active.value))
const afterSave = (text: string) => `${t('mediaCrop.savedShort')} ${text}`
const progress = computed(() => {
  if (!waiting.value) return ''
  return saving.value || busy.value ? t('mediaCrop.saving') : afterSave(rendering.text.value)
})
const phase = computed<'saving' | 'generating' | null>(() => {
  if (saving.value || busy.value) return 'saving'
  return rendering.active.value ? 'generating' : null
})
const locked = computed(() => waiting.value || versionUnknown.value || src.value === '')
const alt = computed(() => props.item?.alt ?? props.item?.filename ?? '')
const description = computed(() =>
  usage.value === null ? t('mediaCrop.usageUnknown') : t('mediaCrop.usage', { n: usage.value }),
)
const panelAttrs = computed(() => {
  const locked = versionUnknown.value ? { 'aria-describedby': lockId } : {}
  if (!hasCover.value)
    return versionUnknown.value ? { role: 'group', 'aria-label': t('mediaCrop.focusTitle'), ...locked } : {}
  const id = tileId(ratio.value ? selected.value : FOCUS_TILE)
  return { role: 'tabpanel', id: `${idPrefix}-panel-${id}`, 'aria-labelledby': `${idPrefix}-tab-${id}`, ...locked }
})

function onRendered(outcome: CropRenderingOutcome): void {
  const canManage = canRetryVariants(capabilities)
  if (outcome === 'ready') toast.success(t('mediaCrop.rendered'))
  else if (outcome === 'failed') toast.warning(t(canManage ? 'mediaCrop.renderFailed' : 'mediaCrop.renderFailedAsk'), 0)
  else toast.warning(t(canManage ? 'mediaCrop.renderStalled' : 'mediaCrop.renderStalledAsk'), 0)
  if (props.open) emit('update:open', false)
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      if (rendering.active.value) toast.success(t('mediaCrop.saved'))
      rendering.reset()
      return
    }
    pending.value = false
    unread.clear()
    rendering.reset()
    selected.value = initialTile(ratios.value, props.sizes)
    status.value = ''
  },
  { immediate: true },
)

const stopPhase = watch(phase, (next) => {
  if (next) status.value = next === 'saving' ? t('mediaCrop.saving') : afterSave(t('mediaCrop.generating'))
})
onUnmounted(stopPhase)

const stopRatios = watch(ratios, (list) => {
  if (selected.value !== FOCUS_TILE && !list.some((candidate) => candidate.key === selected.value))
    selected.value = FOCUS_TILE
})
onUnmounted(stopRatios)

function onCrop(key: string, rect: MediaRect | null): void {
  editor.setCrop(key, rect)
  if (rect === null) status.value = t('mediaCrop.resetDone', { key })
}

const initialTarget = () =>
  root.value?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
  root.value?.querySelector<HTMLElement>('.ui-rect-select__surface') ??
  measuringStatus.value

function onOpenAutoFocus(event: Event): void {
  event.preventDefault()
  void nextTick(() => initialTarget()?.focus())
}

const stopMeasured = watch(measured, (isMeasured) => {
  if (!isMeasured || !import.meta.client) return
  const active = document.activeElement
  if (active !== measuringStatus.value && active !== null && root.value?.contains(active)) return
  void nextTick(() => initialTarget()?.focus())
})
onUnmounted(stopMeasured)

const saveButton = ref<{ focus: () => void } | null>(null)
const ask = useConfirmQuestion()
const unsaved = () => dirty.value || pending.value || unread.size > 0
useUnsavedGuard(
  () => props.open && unsaved(),
  () => cropQuestion(t),
  { updateDrops: leavesContent, saving: () => !asking.value && (saving.value || busy.value) },
)

async function onOpenChange(value: boolean): Promise<void> {
  if (!value && unsaved() && !(await ask(cropQuestion(t)))) return
  emit('update:open', value)
}

async function keepFocus(): Promise<void> {
  await nextTick()
  const active = document.activeElement
  if (active === null || active === document.body || (active instanceof HTMLElement && active.matches(':disabled')))
    initialTarget()?.focus()
}

watch(question, (next, previous) => {
  if (next === null && previous) void keepFocus()
})

async function onSave(): Promise<void> {
  const [first] = unread.keys()
  if (first !== undefined) {
    selected.value = first.slice(0, first.lastIndexOf('/'))
    await nextTick()
    root.value?.querySelector<HTMLElement>('input[data-unreadable]')?.focus()
    return
  }
  if (!dirty.value || busy.value || saving.value) return
  saving.value = true
  void keepFocus()
  try {
    const saved = await editor.save()
    if (!saved) {
      status.value = plainText(error.value)
      await nextTick()
      const line = root.value?.querySelector('[data-test="crop-error"]')
      if (typeof line?.scrollIntoView === 'function') line.scrollIntoView({ block: 'nearest' })
      saveButton.value?.focus()
      return
    }
    emit('saved', saved.item)
    if (saved.written && rendering.follow(saved.item)) return
    if (saved.written) toast.success(t('mediaCrop.saved'))
    emit('update:open', false)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    nested
    size="screen"
    :title="t('mediaCrop.title', { name: item?.filename ?? '' })"
    :title-file="item?.filename"
    :description="description"
    :locked="saving || busy"
    @update:open="onOpenChange"
    @open-auto-focus="onOpenAutoFocus"
  >
    <KestrelMediaVersionLocked
      v-if="item && versionUnknown"
      :id="lockId"
      class="media-crop__locked"
      :reason="framingVersionUnknownText(t)"
      data-test="crop-locked"
    />
    <div v-if="item" ref="root" class="media-crop" :class="{ 'media-crop--single': !hasCover }">
      <KestrelMediaCropTiles
        v-if="hasCover"
        v-model:selected="selected"
        :id-prefix="idPrefix"
        :src="src"
        :draft="draft"
        :ratios="shownRatios"
        :usages="usages"
        :misses="misses"
        :width="width"
        :height="height"
      />
      <div v-bind="panelAttrs" class="media-crop__panel">
        <div v-if="!measured" class="media-crop__measuring">
          <p ref="measuringStatus" role="status" tabindex="-1">
            {{ measureFailed ? t('mediaCrop.measureFailed') : t('mediaCrop.measuring') }}
          </p>
        </div>
        <KestrelMediaCropRatio
          v-else-if="ratio"
          :key="ratio.key"
          :src="src"
          :alt="alt"
          :draft="draft"
          :ratio="ratio"
          :uses="usages[ratio.key]"
          :sizes="cropSizes"
          :miss="misses[ratio.key] ?? null"
          :width="width"
          :height="height"
          :error="error"
          :error-tone="errorTone"
          :disabled="locked"
          @crop="onCrop"
          @pending="pending = $event"
        />
        <KestrelMediaCropFocus
          v-else
          :src="src"
          :alt="alt"
          :draft="draft"
          :misses="misses"
          :cover="hasCover"
          :error="error"
          :error-tone="errorTone"
          :disabled="locked"
          @focus="editor.setFocus"
        />
      </div>
      <KestrelUiLiveStatus :message="status" />
    </div>
    <template #footer>
      <KestrelUiDialogCancel
        :disabled="saving || busy"
        :label="rendering.active.value ? t('common.close') : undefined"
        @cancel="onOpenChange(false)"
      />
      <p class="media-crop__rendering" data-test="crop-rendering">{{ progress }}</p>
      <KestrelUiButton
        ref="saveButton"
        variant="primary"
        :loading="waiting"
        :disabled="!waiting && (versionUnknown || !(dirty || pending || unread.size > 0))"
        @click="onSave"
        >{{ t('common.save') }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
  <KestrelMediaFramingConflict v-if="questionShown" :key="questionShown.id" :question="questionShown" />
</template>

<style lang="scss" scoped>
@use '../assets/scss/crop-stage';

.media-crop {
  display: grid;
  grid-template-columns: minmax(0, 16rem) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--k-space-6);
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.media-crop__locked {
  margin-bottom: var(--k-space-6);
}
.media-crop--single {
  grid-template-columns: minmax(0, 1fr);
}
.media-crop__rendering {
  align-self: center;
  min-width: 0;
  margin: 0;
  margin-inline-end: var(--k-space-8);
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  text-align: end;

  &:empty {
    margin-inline-end: calc(var(--k-space-6) * -1);
  }
}
.media-crop__panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
}
.media-crop__measuring {
  display: grid;
  place-items: center;
  min-height: 12rem;
  padding: var(--k-space-8);
  border: 1px solid var(--k-border);
  border-radius: var(--k-radius-lg);
  background: var(--k-bg-canvas);
  color: var(--k-text-secondary);

  p {
    margin: 0;
  }
}

@media (max-width: crop-stage.$narrow) {
  .media-crop {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
    grid-auto-rows: max-content;
    align-content: start;
    overflow-x: hidden;
    overflow-y: auto;
  }
  .media-crop__panel {
    grid-template-rows: none;
    min-height: auto;
  }
}
</style>
