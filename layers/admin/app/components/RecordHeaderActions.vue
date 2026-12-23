<script setup lang="ts">
import { repairStep, type FailedBlockName } from '../utils/render-failure'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { MenuItem } from './ui/Menu.vue'
import { layoutTransitions, type TransitionView } from '../utils/workflow-transitions'
import type { WorkingCopyState } from '../utils/working-copy'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useKeptFocus } from '#kestrel-admin/composables/useKeptFocus'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'
import { useHeaderFold } from '#kestrel-admin/composables/useHeaderFold'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  collection?: string
  recordId?: string
  showHistory: boolean
  saving: boolean
  canUndo: boolean
  canRedo: boolean
  canSave: boolean
  canWrite: boolean
  canDelete: boolean
  canDuplicate: boolean
  duplicating: boolean
  deleting: boolean
  formId: string
  workflow?: Workflow
  canPublish: boolean
  published: boolean
  publishBlocked: boolean
  dirty: boolean
  behind?: boolean
  status?: string
  stateWord?: string
  savedAt?: number | null
  neverSaved?: boolean
  deliveryEnabled: boolean
  delivery: DeliveryEntry[] | null
  deliveryLoading: boolean
  redirected?: string | null
  deliveryWait: 'pending' | 'overdue' | 'retrying' | null
  locale?: string
  blockName?: FailedBlockName
  publicUrl: string
  gone?: boolean
  canRecreate?: boolean
  transitions?: readonly TransitionView[]
  running?: string | null
  copy?: WorkingCopyState
  savesCopy?: boolean
  stepping?: 'publish' | 'unpublish' | null
}>()

const emit = defineEmits<{
  history: []
  undo: []
  redo: []
  cancel: []
  delete: []
  duplicate: []
  publish: []
  unpublish: []
  transition: [name: string]
  schedule: [name: string]
  apply: []
  discard: []
  showBlock: [id: string]
  retried: []
}>()

const { t } = useT()
const isPhone = useIsPhone()
const narrow = useMediaQuery('(max-width: 1099px)')
const wraps = useMediaQuery('(max-width: 999px)')
const root = ref<HTMLElement | null>(null)
const { level, brief } = useHeaderFold(
  root,
  computed(() => (!isPhone.value && narrow.value ? 5 : 0)),
  computed(() => (isPhone.value || wraps.value ? 'wraps' : narrow.value ? 'own' : 'beside')),
)
const folded = computed(() => ({
  duplicate: level.value >= 1,
  delete: level.value >= 2,
  history: level.value >= 3,
  open: level.value >= 4,
  cancel: level.value >= 5,
  secondary: level.value >= 6,
  steps: level.value >= 7,
  tight: level.value >= 8,
  badge: level.value >= 9,
  quiet: level.value >= 10,
  icons: level.value >= 11,
}))

const copyReserved = ref(false)
const stopCopyReserve = watch(() => [props.savesCopy, props.copy?.live], ([saves, live]) => {
  if (saves) copyReserved.value = true
  else if (live !== true) copyReserved.value = false
}, { immediate: true })
onUnmounted(stopCopyReserve)

const blockReason = computed(() => (props.copy?.blocked === 'sameActor' ? t('workingCopy.blockedSameActor') : props.copy?.blocked === 'noRight' ? t('workingCopy.blockedNoRight') : undefined))
const applies = computed(() => props.copy?.canApply === true || props.copy?.blocked === 'noRight')
const awaitsCopy = computed(() => copyReserved.value && !applies.value && props.copy !== undefined)
const statusAndButtons = computed(() => (wraps.value ? ['buttons', 'status'] as const : ['status', 'buttons'] as const))
useKeptFocus(wraps)
const offersApply = computed(() => applies.value || awaitsCopy.value && !wraps.value)
const applyBlock = computed(() => (applies.value ? blockReason.value : props.copy?.mayApply === false ? t('workingCopy.blockedNoRight') : t('workingCopy.noCopyYet')))
const applyOff = computed(() => !applies.value || props.saving || props.gone === true || props.copy?.blocked !== null)
const reservesApply = computed(() => !isPhone.value && !wraps.value && copyReserved.value && !applies.value)
const recreates = computed(() => props.gone === true && props.canRecreate === true)
const saveLabel = computed(() => (recreates.value ? t('editor.conflictRecreate') : t('common.save')))
const savesIntoCopy = computed(() => props.savesCopy === true && !recreates.value)
const saveTip = computed(() => (props.savesCopy ? t('workingCopy.save') : t('common.save')))
const saveName = computed(() => (savesIntoCopy.value ? t('workingCopy.saveName') : folded.value.icons ? saveTip.value : undefined))
const saveOff = computed(() => !props.canSave || props.saving)
const saveNamed = computed(() => saveName.value !== undefined)
const saveHint = computed(() => [saveNamed.value ? saveTip.value : undefined, props.canSave ? undefined : t('editor.noChangesToSave')].filter(Boolean).join(' · '))
const applyHint = computed(() => [t('workingCopy.apply'), applyBlock.value].filter(Boolean).join(' · '))
const copyInfo = computed(() => {
  if (props.copy?.live !== true || !props.canWrite) return undefined
  return props.copy.pending ? t('workingCopy.info.copy') : t('workingCopy.info.live')
})

const NO_CHANGES_ID = 'record-editor-no-changes'
const PUBLISH_BLOCKED_ID = 'record-editor-publish-blocked'

const transitionLayout = computed(() => (props.transitions === undefined ? undefined : layoutTransitions(props.transitions, props.workflow?.live)))
const stepsBusy = computed(() => props.saving || props.gone === true || props.running !== null && props.running !== undefined)

const stepMenuItems = computed(() => [
  ...(transitionLayout.value?.more ?? []).map((view) => ({ label: view.label, value: `transition:${view.transition.name}`, disabled: stepsBusy.value || !view.available, ...(view.available ? {} : { hint: view.reason }) })),
  ...(transitionLayout.value?.schedulable ?? []).map((view) => ({ label: t('workflow.scheduleItem', { action: view.label }), value: `schedule:${view.transition.name}`, disabled: stepsBusy.value })),
])
const copyItems = computed(() => (props.copy?.canDiscard ? [{ label: t('workingCopy.discard'), value: 'discardCopy', disabled: props.saving || props.gone, danger: true, separatorBefore: true }] : []))
const publishFirst = computed(() => props.transitions === undefined
  ? props.workflow !== undefined && props.canPublish && !props.published
  : props.transitions.some((view) => view.transition.to === props.workflow?.live && view.available))

const secondaryStep = computed(() => {
  const main = transitionLayout.value?.main
  return main !== undefined && main.transition.from.includes(props.workflow?.live ?? '') ? main : undefined
})
const unpublishes = computed(() => props.transitions === undefined && props.workflow !== undefined && props.canPublish && !publishFirst.value)

const historyItem = computed(() => (props.showHistory ? [{ label: t('revisions.open'), value: 'history', disabled: props.saving }] : []))
const duplicateItem = computed(() => (props.canDuplicate ? [{ label: t('editor.duplicate'), value: 'duplicate', disabled: props.saving || props.duplicating }] : []))
const deleteItem = computed(() => (props.canDelete ? [{ label: t('common.delete'), value: 'delete', disabled: props.saving || props.gone || props.deleting, danger: true, separatorBefore: true }] : []))
const cancelItem = computed(() => ({ label: props.canWrite ? t('common.cancel') : t('common.close'), value: 'cancel', disabled: props.saving }))

const cancelFolded = computed(() => !isPhone.value && folded.value.cancel && (props.showHistory || props.canDuplicate || props.canDelete))

const foldedItems = computed(() => [
  ...(folded.value.history ? historyItem.value : []),
  ...(folded.value.steps && props.canWrite
    ? [
        { label: t('history.undo'), value: 'undo', disabled: props.saving || !props.canUndo },
        { label: t('history.redo'), value: 'redo', disabled: props.saving || !props.canRedo },
      ]
    : []),
  ...(folded.value.duplicate ? duplicateItem.value : []),
  ...(folded.value.open && props.publicUrl && online.value ? [{ label: t('editorStatus.openPage'), value: 'openPage' }] : []),
  ...(folded.value.secondary && secondaryStep.value ? [{ label: secondaryStep.value.label, value: `transition:${secondaryStep.value.transition.name}`, disabled: stepsBusy.value || !secondaryStep.value.available, ...(secondaryStep.value.available ? {} : { hint: secondaryStep.value.reason }) }] : []),
  ...(folded.value.secondary && unpublishes.value ? [{ label: t('common.unpublish'), value: 'unpublish', disabled: props.saving || props.gone }] : []),
  ...(cancelFolded.value ? [cancelItem.value] : []),
  ...(folded.value.delete ? deleteItem.value : []),
])

const stepRunning = computed(() => {
  const name = props.running
  if (!name) return false
  return stepMenuItems.value.some((item) => item.value === `transition:${name}`) || (folded.value.secondary && secondaryStep.value?.transition.name === name)
})
const moreBusy = computed(() => props.duplicating || props.deleting || stepRunning.value || (folded.value.secondary && !!props.stepping))

const moreMenu = computed(() => {
  if (isPhone.value) return []
  const steps = stepMenuItems.value.map((item, index) => (index === 0 && foldedItems.value.length > 0 ? { ...item, separatorBefore: true } : item))
  return [...foldedItems.value, ...steps, ...copyItems.value]
})

const online = computed(() => {
  const entry = props.delivery?.find((d) => d.locale === props.locale)
  return entry?.state === 'live' || (entry?.state === 'error' && !!entry.publishedAt)
})

const inRow = (show: boolean, away: boolean): boolean => show && !isPhone.value && !(narrow.value && away)
const hasLeading = computed(() => (props.showHistory && !folded.value.history) || (props.canDuplicate && !folded.value.duplicate) || (props.canDelete && !folded.value.delete))

const transitionItems = computed(() => [
  ...(props.transitions ?? []).map((view) => ({ label: view.label, value: `transition:${view.transition.name}`, disabled: stepsBusy.value || !view.available, ...(view.available ? {} : { hint: view.reason }) })),
  ...(transitionLayout.value?.schedulable ?? []).map((view) => ({ label: t('workflow.scheduleItem', { action: view.label }), value: `schedule:${view.transition.name}`, disabled: stepsBusy.value })),
])

const publishingValues = computed(() => new Set(['publish', 'applyCopy', ...(props.transitions ?? []).filter((view) => view.transition.to === props.workflow?.live).map((view) => `transition:${view.transition.name}`)]))

function publishingFirst<T extends { value: string, disabled: boolean }>(items: T[]): T[] {
  const first = items.find((item) => publishingValues.value.has(item.value) && !item.disabled)
  return first === undefined ? items : [first, ...items.filter((item) => item !== first)]
}

const overflowItems = computed<MenuItem[]>(() => {
  const items = [
    ...(props.showHistory ? [{ label: t('revisions.open'), value: 'history', disabled: props.saving }] : []),
    ...(props.canWrite
      ? [
          { label: t('history.undo'), value: 'undo', disabled: props.saving || !props.canUndo },
          { label: t('history.redo'), value: 'redo', disabled: props.saving || !props.canRedo },
        ]
      : []),
    ...(props.canDuplicate ? [{ label: t('editor.duplicate'), value: 'duplicate', disabled: props.saving || props.duplicating }] : []),
    ...transitionItems.value,
    ...(props.transitions === undefined && props.workflow && props.canPublish
      ? [
          props.published
            ? { label: t('common.unpublish'), value: 'unpublish', disabled: props.saving || props.gone }
            : { label: t('common.publish'), value: 'publish', disabled: props.saving || props.publishBlocked || props.gone },
        ]
      : []),
    ...((applies.value || awaitsCopy.value) ? [{ label: t('common.publish'), value: 'applyCopy', disabled: applyOff.value || props.copy?.applying === true, ...(applyBlock.value === undefined ? {} : { hint: applyBlock.value }) }] : []),
    ...(props.canDelete ? [{ label: t('common.delete'), value: 'delete', disabled: props.saving || props.gone || props.deleting, danger: true }] : []),
    ...copyItems.value,
  ]
  return publishingFirst(items)
})

const overflowHandlers: Record<string, () => void> = {
  history: () => emit('history'),
  undo: () => emit('undo'),
  redo: () => emit('redo'),
  duplicate: () => emit('duplicate'),
  cancel: () => emit('cancel'),
  delete: () => emit('delete'),
  publish: () => emit('publish'),
  unpublish: () => emit('unpublish'),
  applyCopy: () => emit('apply'),
  openPage: () => { window.open(props.publicUrl, '_blank', 'noopener') },
  discardCopy: () => emit('discard'),
}

const historyOnly = computed(() => props.showHistory && overflowItems.value.length === 1)

function onOverflowSelect(value: string) {
  if (value.startsWith('transition:')) emit('transition', value.slice('transition:'.length))
  else if (value.startsWith('schedule:')) emit('schedule', value.slice('schedule:'.length))
  else overflowHandlers[value]?.()
}
</script>

<template>
  <div ref="root" class="record-actions">
    <KestrelUiLiveStatus :message="duplicating ? t('duplicate.running') : ''" />
    <slot v-if="!wraps" name="status" />
    <span v-if="inRow(showHistory, folded.history)" v-show="!folded.history" class="record-actions__fold">
      <KestrelUiTooltip side="bottom">
        <KestrelUiButton type="button" variant="icon" size="md" icon="history" :disabled="saving" :aria-label="t('revisions.open')" @click="emit('history')" />
        <template #content>{{ t('revisions.open') }}</template>
      </KestrelUiTooltip>
    </span>
    <span v-if="inRow(canDuplicate, folded.duplicate)" v-show="!folded.duplicate" class="record-actions__fold">
      <KestrelUiTooltip side="bottom">
        <KestrelUiButton type="button" variant="icon" size="md" icon="copy" :loading="duplicating" :disabled="saving" :aria-label="t('editor.duplicate')" @click="emit('duplicate')" />
        <template #content>{{ t('editor.duplicate') }}</template>
      </KestrelUiTooltip>
    </span>
    <span v-if="inRow(canDelete, folded.delete)" v-show="!folded.delete" class="record-actions__fold">
      <KestrelUiButton variant="danger" size="md" icon="trash" :loading="deleting" :disabled="saving || gone" @click="emit('delete')">{{ t('common.delete') }}</KestrelUiButton>
    </span>
    <KestrelUiActionMenu
      v-if="moreMenu.length"
      :items="moreMenu"
      :label="t('editor.moreActions')"
      :busy="moreBusy"
      @select="onOverflowSelect"
    >
      <template #trigger>
        <KestrelUiButton type="button" variant="secondary" size="md" icon="more-horizontal" :loading="moreBusy" :aria-label="t('editor.moreActions')" :aria-busy="moreBusy || undefined" class="record-actions__more"><template v-if="!folded.tight" #default>{{ t('editor.moreShort') }}</template></KestrelUiButton>
      </template>
    </KestrelUiActionMenu>
    <span v-else-if="reservesApply" class="record-actions__room" aria-hidden="true" inert>
      <KestrelUiButton type="button" variant="secondary" size="md" icon="more-horizontal" tabindex="-1" disabled><template v-if="!folded.tight" #default>{{ t('editor.moreShort') }}</template></KestrelUiButton>
    </span>

    <KestrelUiSeparator v-if="!isPhone && canWrite && !folded.steps && (moreMenu.length > 0 || hasLeading)" class="record-actions__sep" />
    <span v-if="!isPhone && canWrite" v-show="!folded.steps" class="record-actions__fold">
      <KestrelEditHistoryButtons :saving="saving" :can-undo="canUndo" :can-redo="canRedo" @undo="emit('undo')" @redo="emit('redo')" />
    </span>
    <KestrelUiSeparator v-if="!isPhone && (canWrite || moreMenu.length > 0 || hasLeading)" class="record-actions__sep" />

    <template v-for="part in statusAndButtons" :key="part">
      <div v-if="part === 'status'" class="record-actions__status">
        <KestrelEditorStatus
          steady
          compact
          :brief="brief"
          :dirty="dirty"
          :behind="behind"
          :saving="saving && !stepping"
          :workflow="workflow"
          :status="status"
          :state-word="stateWord"
          :saved-at="savedAt"
          :working-copy="copy?.pending === true && copy.live"
          :reserve-working-copy="copyReserved"
          :copy-info="copyInfo"
          reserve-date
          :hide-open="folded.open"
          :hide-live-word="folded.quiet"
          :hide-live-badge="folded.badge"
          :never-saved="neverSaved"
          :delivery-enabled="deliveryEnabled"
          :delivery="delivery"
          :delivery-loading="deliveryLoading"
          :redirected="redirected"
          :delivery-wait="deliveryWait"
          :locale="locale"
          :collection="collection"
          :record-id="recordId"
          :repair-step="repairStep({ canWrite, savesCopy: savesCopy === true, copy })"
          :block-name="blockName"
          :public-url="publicUrl"
          @show-block="emit('showBlock', $event)"
          @retried="emit('retried')"
        />
        <slot v-if="wraps" name="status" />
      </div>

      <div v-else class="record-actions__main">
        <span v-if="isPhone || !(narrow && cancelFolded)" v-show="!cancelFolded" class="record-actions__fold">
          <KestrelUiButton type="button" variant="secondary" size="md" icon="x" class="record-actions__cancel" :disabled="saving" @click="emit('cancel')">{{ canWrite ? t('common.cancel') : t('common.close') }}</KestrelUiButton>
        </span>
        <template v-if="canWrite">
          <KestrelUiDisabledHint :reason="saveOff ? saveHint || undefined : undefined">
            <KestrelUiTooltip side="bottom" :disabled="saveOff || !saveNamed">
              <KestrelUiButton
                type="submit"
                :form="formId"
                :variant="(publishFirst || copy?.canApply) && !isPhone ? 'secondary' : 'primary'"
                size="md"
                icon="save"
                :loading="saving && !stepping"
                :disabled="saveOff"
                :aria-describedby="canSave ? undefined : NO_CHANGES_ID"
                :aria-label="saveName"
              ><template v-if="!folded.icons" #default>{{ saveLabel }}</template></KestrelUiButton>
              <template #content>{{ saveTip }}</template>
            </KestrelUiTooltip>
          </KestrelUiDisabledHint>
          <KestrelUiDisabledHint v-if="!isPhone && copy && offersApply" :reason="applyOff ? applyHint || undefined : undefined">
            <KestrelUiTooltip side="bottom" :disabled="applyOff">
              <KestrelUiButton type="button" variant="primary" size="md" icon="upload" :loading="copy.applying" :disabled="applyOff" data-test="working-copy-apply" :aria-label="t('workingCopy.applyName')" @click="emit('apply')"><template v-if="!folded.icons" #default>{{ t('common.publish') }}</template></KestrelUiButton>
              <template #content>{{ t('workingCopy.apply') }}</template>
            </KestrelUiTooltip>
          </KestrelUiDisabledHint>
          <span :id="NO_CHANGES_ID" class="record-actions__hint">{{ t('editor.noChangesToSave') }}</span>
        </template>
        <span v-if="!isPhone && transitions" v-show="!(folded.secondary && secondaryStep)" class="record-actions__fold">
          <KestrelRecordTransitions :views="transitions" :live="workflow?.live" :busy="stepsBusy" :running="running" @run="emit('transition', $event)" />
        </span>
        <template v-else-if="!isPhone">
          <KestrelUiDisabledHint v-if="publishFirst" :reason="publishBlocked ? t('editor.publishNeedsTranslation') : undefined">
            <KestrelUiButton type="button" variant="primary" size="md" icon="upload" :loading="stepping === 'publish'" :disabled="saving || publishBlocked || gone" :aria-describedby="publishBlocked ? PUBLISH_BLOCKED_ID : undefined" @click="emit('publish')">{{ t('common.publish') }}</KestrelUiButton>
          </KestrelUiDisabledHint>
          <span v-else-if="unpublishes" v-show="!folded.secondary" class="record-actions__fold">
            <KestrelUiButton type="button" variant="secondary" size="md" icon="undo" :loading="stepping === 'unpublish'" :disabled="saving || gone" @click="emit('unpublish')">{{ t('common.unpublish') }}</KestrelUiButton>
          </span>
          <span v-if="publishFirst && publishBlocked" :id="PUBLISH_BLOCKED_ID" class="record-actions__hint">{{ t('editor.publishNeedsTranslation') }}</span>
        </template>
        <template v-else>
          <KestrelUiTooltip v-if="historyOnly">
            <KestrelUiButton type="button" variant="icon" size="md" icon="history" :disabled="saving" :aria-label="t('revisions.open')" class="record-actions__more-phone" @click="emit('history')" />
            <template #content>{{ t('revisions.open') }}</template>
          </KestrelUiTooltip>
          <KestrelUiActionMenu
            v-else-if="overflowItems.length"
            :items="overflowItems"
            :label="t('editor.moreActions')"
            :busy="duplicating || deleting || !!stepping"
            trigger-class="ui-button--icon ui-button--icon-md record-actions__more-phone"
            @select="onOverflowSelect"
          ><KestrelUiSpinner v-if="duplicating || deleting || stepping" :size="16" /><KestrelUiIcon v-else name="more-horizontal" :size="18" /></KestrelUiActionMenu>
        </template>
      </div>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-actions {
    display: flex;
    align-items: center;
    --ui-bar-gap: var(--k-space-4);
    gap: var(--ui-bar-gap);
    min-width: 0;
    margin-inline-start: auto;

    .ui-separator {
      --ui-separator-space: var(--k-space-4);
    }

    &__fold {
      display: contents;
    }

    &__room {
      display: inline-flex;
      opacity: 0;
      pointer-events: none;
    }

    &__more {
      flex-shrink: 0;
    }

    &__more-phone {
      min-inline-size: 32px;
      min-block-size: 32px;
    }

    &__hint {
      @include mixins.sr-only;
    }

    &__status {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: var(--k-space-8);
      min-width: 0;
      margin-inline-end: var(--k-space-4);
      white-space: nowrap;
    }

    &__main {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: var(--k-space-6) var(--k-space-8);
    }

    @media (max-width: 342px) {
      &__cancel {
        position: relative;

        .ui-button__label {
          @include mixins.sr-only;
        }
      }
    }

    @media (max-width: 999px) {
      flex-wrap: wrap;
      row-gap: var(--k-space-4);
      margin-inline-start: 0;

      .record-actions__sep:has(+ .record-actions__status) {
        display: none;
      }

      &__main {
        flex-wrap: wrap;
        flex-shrink: 1;
      }

      &__status {
        flex: 1 1 100%;
        white-space: normal;

        .editor-status-group {
          flex-wrap: wrap;
        }
      }
    }
  }

  @media (min-width: 40.0625rem) and (max-width: 999px) {
    .record-actions__status {
      .editor-status {
        margin-inline-start: calc(-1 * var(--k-space-4));
      }

      .editor-status__slot:empty,
      .editor-status__ghost {
        display: none;
      }
    }
  }

  @media (min-width: 641px) and (max-width: 1099px) {
    .admin-bar:has(.record-actions) {
      row-gap: var(--k-space-4);
      padding-block: var(--k-space-4);
    }
  }

  .admin-bar:has(.admin-bell) .record-actions {
    &__status {
      margin-inline-end: 0;
    }
  }
}
</style>
