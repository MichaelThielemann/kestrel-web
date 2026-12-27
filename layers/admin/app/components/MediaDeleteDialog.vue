<script setup lang="ts">
import { messageOf } from '#kestrel-admin/utils/display-text'
import { computed, nextTick, ref, useId, watch } from 'vue'
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'
import type { HeldUndo } from '../composables/useMediaUndo'
import type { RemovalDialogState } from '../utils/media-removal'
import { removalFacts, removalView } from '../utils/media-removal-view'
import { useT } from '#kestrel-admin/composables/useT'
import { useTrashUntil } from '#kestrel-admin/composables/useTrashUntil'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{
  state: RemovalDialogState | null
  busy?: boolean
  error?: DisplayText | null
  startFailure?: StartFailure | null
  undo?: HeldUndo | null
  unsaved?: boolean
}>()
const emit = defineEmits<{ confirm: [boolean]; cancel: []; undo: []; retry: []; again: [string[]] }>()

const { t, lang } = useT()
const recursive = ref(false)
const until = useTrashUntil('files', () => (props.state?.files ?? 0) + (props.state?.folders ?? 0) * 2 > 1)
const view = computed(() =>
  props.state ? removalView(t, props.state, recursive.value, until.value, lang.value) : null,
)
const facts = computed(() =>
  props.state && view.value?.blocked === false ? removalFacts(t, lang.value, props.state) : [],
)
const progress = computed(() => props.state?.progress ?? null)
const stoppable = computed(() => props.busy === true && props.state?.stoppable === true)
const closing = computed(() => props.state?.finished === true || view.value?.blocked === true)
const leaves = computed(
  () => view.value?.retry?.danger === true && (props.state?.mode === 'purge' || props.state?.mode === 'empty'),
)
const cancelLabel = computed(() =>
  stoppable.value
    ? t('media.remove.stop')
    : leaves.value
      ? t('trash.omit.leave')
      : closing.value
        ? t('media.remove.close')
        : t('common.cancel'),
)
const held = computed(() => (props.state?.finished ? (props.undo ?? null) : null))
const spoken = computed(() => {
  if (props.state?.finished)
    return [
      view.value?.title,
      held.value?.message,
      ...new Set((view.value?.notRun ?? []).map((row) => messageOf(row.reason))),
    ]
      .filter(Boolean)
      .join('. ')
  return (view.value?.alerts ?? []).flatMap((alert) => (alert.spoken ? [messageOf(alert.text)] : [])).join(' ')
})

const rowOf = (id: string) => view.value?.rows.find((row) => row.id === id)

const running = computed(
  () =>
    props.busy === true &&
    props.state !== null &&
    !props.state.finished &&
    !props.state.rechecking &&
    !props.startFailure,
)

const contentsId = useId()
const pauseId = useId()
const paused = computed(() => (props.state && !props.state.finished ? props.state.pause : null))
const describedBy = computed(() => (paused.value ? pauseId : view.value?.nothingLeft ? contentsId : undefined))
watch(
  () => props.state === null,
  (closed) => {
    if (closed) recursive.value = false
  },
)

const errorBox = ref<HTMLElement | null>(null)
watch(errorBox, (box) => {
  box?.scrollIntoView?.({ block: 'nearest' })
})

const cancelButton = ref<{ focus: () => void } | null>(null)
const undoButton = ref<{ focus: () => void } | null>(null)
function onOpenAutoFocus(e: Event) {
  e.preventDefault()
  cancelButton.value?.focus()
}
watch(
  () => props.state?.changed,
  (times) => {
    if (!times) return
    recursive.value = false
    void nextTick(() => cancelButton.value?.focus())
  },
)
watch(
  () => props.state,
  (next, prev) => {
    if (!next || !prev || next.finished === prev.finished) return
    if (!next.finished) recursive.value = false
    void nextTick(() => (undoButton.value ?? cancelButton.value)?.focus())
  },
)
</script>

<template>
  <KestrelUiDialog
    :open="state !== null"
    nested
    :title="view?.title ?? ''"
    :title-file="view?.file"
    :locked="busy && !stoppable"
    @update:open="
      (v) => {
        if (!v) emit('cancel')
      }
    "
    @open-auto-focus="onOpenAutoFocus"
  >
    <div v-if="state && view" class="ui-dialog__stack">
      <p v-if="view.hint" class="media-remove__hint">{{ view.hint }}</p>
      <div v-if="view.contents?.offer" class="media-remove__contents">
        <label class="media-remove__recursive">
          <KestrelUiCheckbox v-model="recursive" :aria-describedby="contentsId" :disabled="busy || state.rechecking" />
          <span>{{ view.contents.offer }}</span>
        </label>
        <p :id="contentsId" class="media-remove__muted">{{ view.contents.note }}</p>
      </div>
      <p v-else-if="view.contents" class="media-remove__hint">{{ view.contents.note }}</p>
      <KestrelUiAlert v-if="unsaved && !state.finished" variant="warning" data-test="remove-unsaved">{{
        state.mode === 'trash' ? t('mediaDetail.removeUnsavedTrash') : t('mediaDetail.removeUnsaved')
      }}</KestrelUiAlert>
      <KestrelUiAlert
        v-for="alert in view.alerts"
        :key="messageOf(alert.text)"
        :variant="alert.variant"
        :live="alert.spoken ? 'off' : 'auto'"
        ><KestrelUiMessageLines :text="alert.text" /><span v-if="alert.errorId" class="media-remove__error-id"
          ><span>{{ t('error.idSegment', { id: alert.errorId }) }}</span
          ><KestrelErrorIdCopy :id="alert.errorId" /></span
      ></KestrelUiAlert>
      <KestrelUiFactsBox v-if="facts.length" :lines="facts" />
      <KestrelBulkResult v-if="view.notRun" :rows="view.notRun">
        <template #entry="{ id }">
          <KestrelUiProgressRow truncate :title="rowOf(id)?.name ?? id">
            <template #leading>
              <KestrelMediaThumb
                v-if="rowOf(id)?.entry"
                :path="rowOf(id)!.entry!.path"
                :content-type="rowOf(id)!.entry!.contentType"
                alt=""
              />
              <KestrelUiIcon v-else :name="rowOf(id)?.folder ? 'folder' : 'file-text'" :size="16" />
            </template>
          </KestrelUiProgressRow>
        </template>
      </KestrelBulkResult>
      <KestrelMediaRemovalList
        v-else-if="view.rows.length"
        :rows="view.rows"
        :class="state.finished ? 'media-remove__problems' : 'media-remove__preview'"
      />
      <p v-if="view.more" class="media-remove__muted">{{ t('media.remove.more', { n: view.more }) }}</p>
      <KestrelUiProgress
        v-if="progress && busy"
        class="media-remove__progress"
        :value="(progress.done / progress.total) * 100"
        :label="t('media.remove.progress')"
        :value-text="t('media.remove.progressText', { done: progress.done, total: progress.total })"
      />
      <p v-if="progress && busy" class="media-remove__muted" aria-hidden="true">
        {{ t('media.remove.progressText', { done: progress.done, total: progress.total }) }}
      </p>
      <p v-if="held" class="media-remove__moved">{{ held.message }}</p>
      <KestrelUiLiveStatus :message="spoken" />
      <div v-if="error && !state.failures.length && !state.skipped.length" ref="errorBox">
        <KestrelUiAlert variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      </div>
      <KestrelBulkStartFailure v-if="startFailure" :failure="startFailure" />
      <KestrelPauseAlert
        :id="pauseId"
        files
        :pause="paused"
        :text="paused ? state.checkFailure : null"
        data-test="remove-paused"
        @again="emit('retry')"
      />
    </div>
    <template #footer>
      <KestrelUiButton
        v-if="held?.undo"
        ref="undoButton"
        variant="ghost"
        icon="rotate-ccw"
        data-test="remove-undo"
        @click="emit('undo')"
        >{{ t('media.trash.undo') }}</KestrelUiButton
      >
      <KestrelUiDialogCancel
        ref="cancelButton"
        :alone="closing && !view?.retry"
        data-test="remove-cancel"
        :disabled="busy && !stoppable"
        :label="cancelLabel"
        @cancel="emit('cancel')"
      />
      <KestrelUiButton
        v-if="view?.retry"
        :variant="view.retry.danger ? 'danger-primary' : 'primary'"
        data-test="remove-again"
        @click="emit('again', view.retry.ids)"
        >{{ view.retry.label }}</KestrelUiButton
      >
      <KestrelUiButton
        v-if="!closing"
        variant="danger-primary"
        :loading="busy || state?.rechecking"
        :disabled="busy || state?.checking"
        :aria-disabled="view?.nothingLeft || paused !== null || undefined"
        :aria-describedby="describedBy"
        data-test="remove-confirm"
        @click="emit('confirm', recursive && view?.contents?.offer !== undefined)"
        >{{ running ? t('media.remove.confirm.running') : view?.confirmLabel }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.media-remove__hint {
  margin: 0;
}
.media-remove__error-id {
  display: flex;
  align-items: center;
  gap: var(--k-space-4);

  > :first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }
}
.media-remove__muted {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
.media-remove__recursive {
  display: flex;
  align-items: flex-start;
  gap: var(--k-space-6);

  > :first-child {
    margin-block-start: calc((1lh - 1rem) / 2);
  }
}
.media-remove__contents {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
}
.media-remove__moved {
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
</style>
