<script setup lang="ts">
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { MenuItem } from './ui/Menu.vue'
import { layoutTransitions, type TransitionView } from '../utils/workflow-transitions'
import type { WorkingCopyState } from '../utils/working-copy'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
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
  deliveryWait: 'pending' | 'overdue' | null
  locale?: string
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
}>()

const { t } = useT()
const isPhone = useIsPhone()
const narrow = useMediaQuery('(max-width: 1399px)')
const narrowWithSteps = useMediaQuery('(max-width: 1599px)')
const isCompact = computed(() => (props.transitions === undefined ? narrow.value : narrowWithSteps.value))

const NO_CHANGES_ID = 'record-editor-no-changes'
const blockReason = computed(() => (props.copy?.blocked === 'sameActor' ? t('workingCopy.blockedSameActor') : props.copy?.blocked === 'noRight' ? t('workingCopy.blockedNoRight') : undefined))
const PUBLISH_BLOCKED_ID = 'record-editor-publish-blocked'

const compactItems = computed(() => [
  ...(props.showHistory ? [{ label: t('revisions.open'), value: 'history', disabled: props.saving }] : []),
  ...(props.canDuplicate ? [{ label: t('editor.duplicate'), value: 'duplicate', disabled: props.saving || props.duplicating }] : []),
  { label: props.canWrite ? t('common.cancel') : t('common.close'), value: 'cancel', disabled: props.saving },
  ...(props.canDelete ? [{ label: t('common.delete'), value: 'delete', disabled: props.saving || props.gone || props.deleting, danger: true, separatorBefore: true }] : []),
])

const transitionLayout = computed(() => (props.transitions === undefined ? undefined : layoutTransitions(props.transitions, props.workflow?.live)))
const stepsBusy = computed(() => props.saving || props.gone === true || props.running !== null && props.running !== undefined)

const stepMenuItems = computed(() => [
  ...(transitionLayout.value?.more ?? []).map((view) => ({ label: view.label, value: `transition:${view.transition.name}`, disabled: stepsBusy.value || !view.available, ...(view.available ? {} : { hint: view.reason }) })),
  ...(transitionLayout.value?.schedulable ?? []).map((view) => ({ label: t('workflow.scheduleItem', { action: view.label }), value: `schedule:${view.transition.name}`, disabled: stepsBusy.value })),
])
const foldedMenu = computed(() => !isPhone.value && isCompact.value && compactItems.value.length > 1)
const copyItems = computed(() => (props.copy?.canDiscard ? [{ label: t('workingCopy.discard'), value: 'discardCopy', disabled: props.saving || props.gone, danger: true, separatorBefore: true }] : []))
const baseMenu = computed(() => {
  if (!isCompact.value) return stepMenuItems.value
  const folded = foldedMenu.value ? compactItems.value : []
  return stepMenuItems.value.length > 0 && folded.length > 0 ? [...folded, ...stepMenuItems.value.map((item, index) => (index === 0 ? { ...item, separatorBefore: true } : item))] : [...folded, ...stepMenuItems.value]
})
const moreMenu = computed(() => (isPhone.value ? [] : [...baseMenu.value, ...copyItems.value]))

const hasLeading = computed(() => props.showHistory || props.canDuplicate || props.canDelete)

const publishFirst = computed(() => props.transitions === undefined
  ? props.workflow !== undefined && props.canPublish && !props.published
  : props.transitions.some((view) => view.transition.to === props.workflow?.live && view.available))

const transitionItems = computed(() => [
  ...(props.transitions ?? []).map((view) => ({ label: view.label, value: `transition:${view.transition.name}`, disabled: stepsBusy.value || !view.available, ...(view.available ? {} : { hint: view.reason }) })),
  ...(transitionLayout.value?.schedulable ?? []).map((view) => ({ label: t('workflow.scheduleItem', { action: view.label }), value: `schedule:${view.transition.name}`, disabled: stepsBusy.value })),
])

const overflowItems = computed<MenuItem[]>(() => [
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
  ...((props.copy?.canApply || props.copy?.blocked === 'noRight') ? [{ label: t('workingCopy.apply'), value: 'applyCopy', disabled: props.saving || props.gone || props.copy.applying || props.copy.blocked !== null, ...(blockReason.value === undefined ? {} : { hint: blockReason.value }) }] : []),
  ...(props.canDelete ? [{ label: t('common.delete'), value: 'delete', disabled: props.saving || props.gone || props.deleting, danger: true }] : []),
  ...copyItems.value,
])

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
  <div class="record-actions">
    <KestrelUiLiveStatus :message="duplicating ? t('duplicate.running') : ''" />
    <template v-if="!isPhone && !isCompact">
        <KestrelUiTooltip v-if="showHistory" side="bottom">
          <KestrelUiButton type="button" variant="ghost" size="sm" icon="history" :disabled="saving" :aria-label="t('revisions.open')" @click="emit('history')" />
          <template #content>{{ t('revisions.open') }}</template>
        </KestrelUiTooltip>
        <KestrelUiTooltip v-if="canDuplicate" side="bottom">
          <KestrelUiButton type="button" variant="ghost" size="sm" icon="copy" :loading="duplicating" :disabled="saving" :aria-label="t('editor.duplicate')" @click="emit('duplicate')" />
          <template #content>{{ t('editor.duplicate') }}</template>
        </KestrelUiTooltip>
    </template>
    <KestrelUiButton v-if="canDelete && !isPhone && !isCompact" variant="danger" size="sm" icon="trash" :loading="deleting" :disabled="saving || gone" @click="emit('delete')">{{ t('common.delete') }}</KestrelUiButton>
    <KestrelUiActionMenu
      v-if="moreMenu.length"
      :items="moreMenu"
      :label="t('editor.moreActions')"
      :busy="duplicating || deleting"
      @select="onOverflowSelect"
    >
      <template #trigger>
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="more-horizontal" :loading="duplicating || deleting" :aria-label="t('editor.moreActions')" class="record-actions__more">{{ t('editor.moreShort') }}</KestrelUiButton>
      </template>
    </KestrelUiActionMenu>

    <span v-if="!isPhone && canWrite && (moreMenu.length > 0 || (hasLeading && !isCompact))" class="record-actions__sep" aria-hidden="true" />
    <KestrelEditHistoryButtons v-if="!isPhone && canWrite" :saving="saving" :can-undo="canUndo" :can-redo="canRedo" @undo="emit('undo')" @redo="emit('redo')" />
    <span v-if="!isPhone && (canWrite || moreMenu.length > 0 || (hasLeading && !isCompact))" class="record-actions__sep" aria-hidden="true" />

    <div class="record-actions__status">
      <KestrelEditorStatus
        steady
        compact
        :dirty="dirty"
        :behind="behind"
        :saving="saving && !stepping"
        :workflow="workflow"
        :status="status"
        :state-word="stateWord"
        :saved-at="savedAt"
        :working-copy="copy?.pending === true && copy.live"
        :reserve-working-copy="savesCopy"
        :never-saved="neverSaved"
        :delivery-enabled="deliveryEnabled"
        :delivery="delivery"
        :delivery-loading="deliveryLoading"
        :redirected="redirected"
        :delivery-wait="deliveryWait"
        :locale="locale"
        :public-url="publicUrl"
      />
      <slot name="status" />
    </div>

    <div class="record-actions__main">
      <KestrelUiButton v-if="!foldedMenu" type="button" variant="secondary" size="sm" icon="x" :disabled="saving" @click="emit('cancel')">{{ canWrite ? t('common.cancel') : t('common.close') }}</KestrelUiButton>
      <template v-if="canWrite">
        <KestrelUiDisabledHint :reason="canSave ? undefined : t('editor.noChangesToSave')">
          <KestrelUiButton
            type="submit"
            :form="formId"
            :variant="(publishFirst || copy?.canApply) && !isPhone ? 'secondary' : 'primary'"
            size="sm"
            icon="save"
            :loading="saving && !stepping"
            :disabled="!canSave || saving"
            :aria-describedby="canSave ? undefined : NO_CHANGES_ID"
          >{{ gone && canRecreate ? t('editor.conflictRecreate') : savesCopy ? t('workingCopy.save') : t('common.save') }}</KestrelUiButton>
        </KestrelUiDisabledHint>
        <KestrelUiDisabledHint v-if="!isPhone && (copy?.canApply || copy?.blocked === 'noRight')" :reason="blockReason">
          <KestrelUiButton type="button" variant="primary" size="sm" icon="upload" :loading="copy.applying" :disabled="saving || gone || copy.blocked !== null" data-test="working-copy-apply" @click="emit('apply')">{{ t('workingCopy.apply') }}</KestrelUiButton>
        </KestrelUiDisabledHint>
        <span :id="NO_CHANGES_ID" class="record-actions__hint">{{ t('editor.noChangesToSave') }}</span>
      </template>
      <template v-if="!isPhone && transitions">
        <KestrelRecordTransitions :views="transitions" :live="workflow?.live" :busy="stepsBusy" :running="running" @run="emit('transition', $event)" />
      </template>
      <template v-else-if="!isPhone">
        <KestrelUiDisabledHint v-if="publishFirst" :reason="publishBlocked ? t('editor.publishNeedsTranslation') : undefined">
          <KestrelUiButton type="button" variant="primary" size="sm" icon="upload" :loading="stepping === 'publish'" :disabled="saving || publishBlocked || gone" :aria-describedby="publishBlocked ? PUBLISH_BLOCKED_ID : undefined" @click="emit('publish')">{{ t('common.publish') }}</KestrelUiButton>
        </KestrelUiDisabledHint>
        <KestrelUiButton v-else-if="workflow && canPublish" type="button" variant="secondary" size="sm" icon="undo" :loading="stepping === 'unpublish'" :disabled="saving || gone" @click="emit('unpublish')">{{ t('common.unpublish') }}</KestrelUiButton>
        <span v-if="publishFirst && publishBlocked" :id="PUBLISH_BLOCKED_ID" class="record-actions__hint">{{ t('editor.publishNeedsTranslation') }}</span>
      </template>
      <template v-else>
        <KestrelUiTooltip v-if="historyOnly">
          <KestrelUiButton type="button" variant="ghost" size="sm" icon="history" :disabled="saving" :aria-label="t('revisions.open')" @click="emit('history')" />
          <template #content>{{ t('revisions.open') }}</template>
        </KestrelUiTooltip>
        <KestrelUiActionMenu
          v-else-if="overflowItems.length"
          :items="overflowItems"
          :label="t('editor.moreActions')"
          :busy="duplicating || deleting || !!stepping"
          trigger-class="ui-button--icon ui-button--icon-sm record-actions__more-phone"
          @select="onOverflowSelect"
        ><KestrelUiSpinner v-if="duplicating || deleting || stepping" :size="15" /><KestrelUiIcon v-else name="more-horizontal" :size="15" /></KestrelUiActionMenu>
      </template>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-actions {
    display: flex;
    align-items: center;
    gap: var(--k-space-4);
    min-width: 0;
    margin-inline-start: auto;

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

    &__sep {
      flex: 0 0 auto;
      width: var(--k-line);
      height: 20px;
      margin-inline: var(--k-space-4);
      background: var(--k-border);
    }

    &__status {
      display: flex;
      flex-shrink: 100000;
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

    @media (max-width: 999px) {
      flex-wrap: wrap;
      row-gap: var(--k-space-6);
      margin-inline-start: 0;

      &__main {
        flex-wrap: wrap;
        flex-shrink: 1;
      }

      &__status {
        order: 3;
        flex: 1 1 100%;
        white-space: normal;

        .editor-status-group {
          flex-wrap: wrap;
        }
      }
    }
  }

  .admin-bar:has(.admin-bell) .record-actions {
    &__sep {
      margin-inline: var(--k-space-2);
    }

    &__status {
      margin-inline-end: 0;
    }
  }
}
</style>
