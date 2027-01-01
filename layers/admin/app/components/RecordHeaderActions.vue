<script setup lang="ts">
import type { EditedDelivery } from '../utils/kept-address'
import type { ApiError } from '#kestrel-core/app/utils/api-error'
import { repairStep, type FailedBlockName } from '../utils/render-failure'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { TransitionView } from '../utils/workflow-transitions'
import { useRecordMenus } from '../composables/useRecordMenus'
import type { WorkingCopyState } from '../utils/working-copy'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useKeptFocus } from '#kestrel-admin/composables/useKeptFocus'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'
import { useHeaderFold } from '#kestrel-admin/composables/useHeaderFold'
import { saveButtonState, saveButtonWords } from '../utils/save-button-state'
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
  deleteBlocked?: string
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
  notStored?: boolean
  deliveryEnabled: boolean
  delivery: EditedDelivery[] | null
  deliveryLoading: boolean
  deliveryFailure?: ApiError | null
  redirected?: string | null
  deliveryWait: 'pending' | 'overdue' | 'retrying' | null
  locale?: string
  blockName?: FailedBlockName
  addressField?: string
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
  showPlace: [pointer: string]
  retried: []
  recheck: []
}>()

const { t } = useT()
const isPhone = useIsPhone()
const narrow = useMediaQuery('(max-width: 1099px)')
const sharedStatusLine = useMediaQuery('(min-width: 360px) and (max-width: 640px)')
const root = ref<HTMLElement | null>(null)
type Menu = { isOpen: () => boolean }
const moreRef = shallowRef<Menu | null>(null)
const phoneMoreRef = shallowRef<Menu | null>(null)
const { level } = useHeaderFold(
  root,
  computed(() => (!isPhone.value && narrow.value ? 3 : 0)),
  computed(() => (isPhone.value || narrow.value ? 'wraps' : 'beside')),
  computed(() => moreRef.value?.isOpen() === true || phoneMoreRef.value?.isOpen() === true),
)
const folded = computed(() => ({
  duplicate: level.value >= 1,
  delete: level.value >= 1,
  history: level.value >= 1,
  moreIcon: level.value >= 1,
  open: level.value >= 2,
  cancel: level.value >= 3,
  secondary: level.value >= 4,
  steps: level.value >= 5,
  quiet: level.value >= 7,
  applyIcon: level.value >= 8,
  saveIcon: level.value >= 9,
}))

const copyReserved = ref(false)
const stopCopyReserve = watch(
  () => [props.savesCopy, props.copy?.live],
  ([saves, live]) => {
    if (saves) copyReserved.value = true
    else if (live !== true) copyReserved.value = false
  },
  { immediate: true },
)
onUnmounted(stopCopyReserve)

const blockReason = computed(() =>
  props.copy?.blocked === 'sameActor'
    ? t('workingCopy.blockedSameActor')
    : props.copy?.blocked === 'noRight'
      ? t('workingCopy.blockedNoRight')
      : undefined,
)
const applies = computed(() => props.copy?.canApply === true || props.copy?.blocked === 'noRight')
const awaitsCopy = computed(() => copyReserved.value && !applies.value && props.copy !== undefined)
const parts = computed(() =>
  narrow.value ? (['history', 'buttons', 'status'] as const) : (['status', 'history', 'buttons'] as const),
)
useKeptFocus(narrow)
const offersApply = computed(() => applies.value || awaitsCopy.value)
const applyBlock = computed(() =>
  applies.value
    ? blockReason.value
    : props.copy?.mayApply === false
      ? t('workingCopy.blockedNoRight')
      : t('workingCopy.noCopyYet'),
)
const applyOff = computed(() => !applies.value || props.saving || props.gone === true || props.copy?.blocked !== null)
const reservesApply = computed(() => !isPhone.value && copyReserved.value && !applies.value)
const changesNotLive = computed(
  () => (props.copy?.pending === true && props.copy.live) || (props.dirty && props.savesCopy === true),
)
const saveWords = computed(() =>
  saveButtonWords(t, {
    gone: props.gone === true,
    canRecreate: props.canRecreate === true,
    intoCopy: props.savesCopy === true,
  }),
)
const save = computed(() =>
  saveButtonState({
    saving: props.saving && !props.stepping,
    dirty: props.dirty,
    canSave: props.canSave,
    neverSaved: props.neverSaved === true,
    notStored: props.notStored === true,
    gone: props.gone === true,
  }),
)
const applyHint = computed(() => [t('workingCopy.apply'), applyBlock.value].filter(Boolean).join(' · '))
const copyInfo = computed(() => {
  if (props.copy?.live !== true || !props.canWrite) return undefined
  return props.copy.pending ? t('workingCopy.info.copy') : t('workingCopy.info.live')
})

const PUBLISH_BLOCKED_ID = 'record-editor-publish-blocked'

const {
  stepsBusy,
  publishFirst,
  secondaryStep,
  unpublishes,
  cancelFolded,
  moreMenu,
  moreBusy,
  overflowItems,
  historyOnly,
  onOverflowSelect,
} = useRecordMenus({ props, emit, folded, applies, awaitsCopy, applyOff, applyBlock, isPhone })

const inRow = (show: boolean, away: boolean): boolean => show && !isPhone.value && !(narrow.value && away)
const hasLeading = computed(
  () =>
    (props.showHistory && !folded.value.history) ||
    (props.canDuplicate && !folded.value.duplicate) ||
    (props.canDelete && !folded.value.delete),
)
</script>

<template>
  <div ref="root" class="record-actions">
    <KestrelUiLiveStatus :message="duplicating ? t('duplicate.running') : ''" />
    <template v-for="part in parts" :key="part">
      <template v-if="part === 'history'">
        <span v-if="inRow(showHistory, folded.history)" v-show="!folded.history" class="record-actions__fold">
          <KestrelUiTooltip side="bottom">
            <KestrelUiButton
              type="button"
              variant="icon"
              size="md"
              icon="history"
              :disabled="saving"
              :aria-label="t('revisions.open')"
              @click="emit('history')"
            />
            <template #content>{{ t('revisions.open') }}</template>
          </KestrelUiTooltip>
        </span>
        <span v-if="inRow(canDuplicate, folded.duplicate)" v-show="!folded.duplicate" class="record-actions__fold">
          <KestrelUiTooltip side="bottom">
            <KestrelUiButton
              type="button"
              variant="icon"
              size="md"
              icon="copy"
              :loading="duplicating"
              :disabled="saving"
              :aria-label="t('editor.duplicate')"
              @click="emit('duplicate')"
            />
            <template #content>{{ t('editor.duplicate') }}</template>
          </KestrelUiTooltip>
        </span>
        <span v-if="inRow(canDelete, folded.delete)" v-show="!folded.delete" class="record-actions__fold">
          <KestrelUiDisabledHint :reason="deleteBlocked">
            <KestrelUiTooltip side="bottom" :disabled="!!deleteBlocked">
              <KestrelUiButton
                type="button"
                variant="icon-danger"
                size="md"
                icon="trash"
                :loading="deleting"
                :disabled="saving || gone || !!deleteBlocked"
                :aria-label="t('common.delete')"
                @click="emit('delete')"
              />
              <template #content>{{ t('common.delete') }}</template>
            </KestrelUiTooltip>
          </KestrelUiDisabledHint>
        </span>
        <KestrelUiActionMenu
          v-if="moreMenu.length"
          :ref="
            (menu) => {
              moreRef = menu as Menu | null
            }
          "
          :items="moreMenu"
          :label="t('editor.moreActions')"
          :busy="moreBusy"
          @select="onOverflowSelect"
        >
          <template #trigger>
            <KestrelUiButton
              type="button"
              variant="secondary"
              size="md"
              icon="more-horizontal"
              :loading="moreBusy"
              :aria-label="t('editor.moreActions')"
              :aria-busy="moreBusy || undefined"
              class="record-actions__more"
              ><template v-if="!folded.moreIcon" #default>{{ t('editor.moreShort') }}</template></KestrelUiButton
            >
          </template>
        </KestrelUiActionMenu>
        <span v-else-if="reservesApply" class="record-actions__room" aria-hidden="true" inert>
          <KestrelUiButton type="button" variant="secondary" size="md" icon="more-horizontal" tabindex="-1" disabled
            ><template v-if="!folded.moreIcon" #default>{{ t('editor.moreShort') }}</template></KestrelUiButton
          >
        </span>

        <KestrelUiSeparator
          v-if="!isPhone && canWrite && !folded.steps && (moreMenu.length > 0 || hasLeading)"
          class="record-actions__sep"
        />
        <span v-if="!isPhone && canWrite" v-show="!folded.steps" class="record-actions__fold">
          <KestrelEditHistoryButtons
            :saving="saving"
            :can-undo="canUndo"
            :can-redo="canRedo"
            @undo="emit('undo')"
            @redo="emit('redo')"
          />
        </span>
        <KestrelUiSeparator
          v-if="!isPhone && (canWrite || moreMenu.length > 0 || hasLeading)"
          class="record-actions__sep"
        />
      </template>

      <div v-else-if="part === 'status'" class="record-actions__status">
        <KestrelEditorStatus
          :dirty="dirty"
          :behind="behind"
          :saving="saving && !stepping"
          :workflow="workflow"
          :status="status"
          :state-word="stateWord"
          :saved-at="savedAt"
          :absent="save.absent"
          :never-saved="neverSaved"
          :copy="changesNotLive"
          :copy-slot="copy?.live === true && canWrite"
          :copy-info="copyInfo"
          :hide-open="folded.open"
          :hide-live-word="folded.quiet"
          :brief-with-copy="sharedStatusLine"
          :delivery-enabled="deliveryEnabled"
          :delivery="delivery"
          :delivery-loading="deliveryLoading"
          :delivery-failure="deliveryFailure"
          :redirected="redirected"
          :delivery-wait="deliveryWait"
          :locale="locale"
          :collection="collection"
          :record-id="recordId"
          :repair-step="repairStep({ canWrite, savesCopy: savesCopy === true, copy })"
          :block-name="blockName"
          :public-url="publicUrl"
          :address-field="addressField"
          @show-block="emit('showBlock', $event)"
          @show-place="emit('showPlace', $event)"
          @retried="emit('retried')"
          @recheck="emit('recheck')"
        />
      </div>

      <div v-else class="record-actions__main">
        <span v-if="isPhone || !(narrow && cancelFolded)" v-show="!cancelFolded" class="record-actions__fold">
          <KestrelUiButton
            type="button"
            variant="secondary"
            size="md"
            icon="x"
            class="record-actions__cancel"
            :disabled="saving"
            @click="emit('cancel')"
            >{{ canWrite ? t('common.cancel') : t('common.close') }}</KestrelUiButton
          >
        </span>
        <template v-if="canWrite">
          <KestrelUiSaveButton
            :state="save.state"
            :off="save.off || saving"
            v-bind="saveWords"
            :tip="savesCopy ? t('workingCopy.save') : undefined"
            :reason="saving ? undefined : t('editor.noChangesToSave')"
            :saved-at="savedAt"
            :form="formId"
            :variant="(publishFirst || copy?.canApply) && !isPhone ? 'secondary' : 'primary'"
            :icon-only="folded.saveIcon"
          />
          <KestrelUiDisabledHint
            v-if="!isPhone && copy && offersApply"
            :reason="applyOff ? applyHint || undefined : undefined"
          >
            <KestrelUiTooltip side="bottom" :disabled="applyOff">
              <KestrelUiButton
                type="button"
                variant="primary"
                size="md"
                :icon="folded.applyIcon ? 'upload' : undefined"
                :loading="copy.applying"
                :disabled="applyOff"
                data-test="working-copy-apply"
                :aria-label="t('workingCopy.applyName')"
                @click="emit('apply')"
                ><template v-if="!folded.applyIcon" #default>{{ t('common.publish') }}</template></KestrelUiButton
              >
              <template #content>{{ t('workingCopy.apply') }}</template>
            </KestrelUiTooltip>
          </KestrelUiDisabledHint>
        </template>
        <span v-if="!isPhone && transitions" v-show="!(folded.secondary && secondaryStep)" class="record-actions__fold">
          <KestrelRecordTransitions
            :views="transitions"
            :live="workflow?.live"
            :busy="stepsBusy"
            :running="running"
            @run="emit('transition', $event)"
          />
        </span>
        <template v-else-if="!isPhone">
          <KestrelUiDisabledHint
            v-if="publishFirst"
            :reason="publishBlocked ? t('editor.publishNeedsTranslation') : undefined"
          >
            <KestrelUiButton
              type="button"
              variant="primary"
              size="md"
              :loading="stepping === 'publish'"
              :disabled="saving || publishBlocked || gone"
              :aria-describedby="publishBlocked ? PUBLISH_BLOCKED_ID : undefined"
              @click="emit('publish')"
              >{{ t('common.publish') }}</KestrelUiButton
            >
          </KestrelUiDisabledHint>
          <span v-else-if="unpublishes" v-show="!folded.secondary" class="record-actions__fold">
            <KestrelUiButton
              type="button"
              variant="secondary"
              size="md"
              icon="globe-off"
              :loading="stepping === 'unpublish'"
              :disabled="saving || gone"
              @click="emit('unpublish')"
              >{{ t('common.unpublish') }}</KestrelUiButton
            >
          </span>
          <span v-if="publishFirst && publishBlocked" :id="PUBLISH_BLOCKED_ID" class="record-actions__hint">{{
            t('editor.publishNeedsTranslation')
          }}</span>
        </template>
        <template v-else>
          <KestrelUiTooltip v-if="historyOnly">
            <KestrelUiButton
              type="button"
              variant="icon"
              size="md"
              icon="history"
              :disabled="saving"
              :aria-label="t('revisions.open')"
              class="record-actions__more-phone"
              @click="emit('history')"
            />
            <template #content>{{ t('revisions.open') }}</template>
          </KestrelUiTooltip>
          <span v-else-if="overflowItems.length" class="record-actions__menu-phone">
            <KestrelUiActionMenu
              :ref="
                (menu) => {
                  phoneMoreRef = menu as Menu | null
                }
              "
              :items="overflowItems"
              :label="t('editor.moreActions')"
              :busy="duplicating || deleting || !!stepping"
              size="md"
              @select="onOverflowSelect"
            />
          </span>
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
    --ui-bar-gap: var(--k-space-2);
    gap: var(--ui-bar-gap);
    min-width: 0;
    margin-inline-start: auto;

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

    &__menu-phone {
      display: flex;
      flex: none;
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

    @media (max-width: 379px) {
      &__cancel {
        position: relative;

        .ui-button__label {
          @include mixins.sr-only;
        }
      }
    }

    @media (max-width: 1099px) {
      flex-wrap: wrap;
      row-gap: var(--k-space-4);
      margin-inline-start: 0;

      .ui-separator {
        --ui-separator-space: var(--k-space-4);
      }

      &__main {
        flex-wrap: wrap;
        flex-shrink: 1;
        margin-inline-end: var(--k-space-4);
      }

      &__status {
        flex-shrink: 1;
        margin-inline: 0;
        white-space: normal;

        .editor-status-group {
          flex-wrap: wrap;
        }

        .editor-status-copy--empty {
          order: 1;
        }
      }
    }

    &__sep[data-dangling] {
      opacity: 0;
    }
  }

  @media (min-width: 1100px) {
    .record-actions__status {
      margin-inline-end: var(--k-space-8);

      .editor-status-group {
        position: relative;
      }

      .editor-status-copy,
      .editor-status-behind,
      .editor-status-live {
        order: -1;
      }

      .editor-status-copy--empty {
        position: absolute;
      }
    }
  }

  @media (min-width: 360px) and (max-width: 640px) {
    .record-actions__status {
      .editor-status-copy--empty {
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
}
</style>
