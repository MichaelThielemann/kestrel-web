import { computed } from 'vue'
import { deliveredOnline } from '../utils/delivery-lamp'
import type { ComputedRef, Ref } from 'vue'
import type { MenuItem } from '../components/ui/Menu.vue'
import type { DeliveryEntry } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { IconName } from '../utils/icons'
import type { ApiError } from '#kestrel-core/app/utils/api-error'
import { layoutTransitions, transitionIcon, type TransitionView } from '../utils/workflow-transitions'
import type { WorkingCopyState } from '../utils/working-copy'
import { useT } from '#kestrel-admin/composables/useT'

/** What the record header's menus are built from. */
export interface RecordMenuProps {
  showHistory: boolean
  saving: boolean
  canUndo: boolean
  canRedo: boolean
  canWrite: boolean
  canDelete: boolean
  /** Why the entry cannot be deleted; without it the deletion is offered. */
  deleteBlocked?: string
  canDuplicate: boolean
  duplicating: boolean
  deleting: boolean
  workflow?: Workflow
  canPublish: boolean
  published: boolean
  publishBlocked: boolean
  delivery: DeliveryEntry[] | null
  deliveryFailure?: ApiError | null
  locale?: string
  publicUrl: string
  gone: boolean
  transitions?: readonly TransitionView[]
  running?: string | null
  copy?: WorkingCopyState
  stepping?: 'publish' | 'unpublish' | null
}

interface RecordMenuEvents {
  history: []
  undo: []
  redo: []
  cancel: []
  delete: []
  duplicate: []
  publish: []
  unpublish: []
  apply: []
  discard: []
  transition: [name: string]
  schedule: [name: string]
}

type Joined<U> = (U extends unknown ? (member: U) => void : never) extends (member: infer I) => void ? I : never

export type RecordMenuEmit = Joined<
  { [E in keyof RecordMenuEvents]: (event: E, ...args: RecordMenuEvents[E]) => void }[keyof RecordMenuEvents]
>

export interface UseRecordMenusOptions {
  props: RecordMenuProps
  emit: RecordMenuEmit
  /** Which actions the header's width has folded out of its row. */
  folded: ComputedRef<Record<'history' | 'steps' | 'duplicate' | 'open' | 'secondary' | 'cancel' | 'delete', boolean>>
  applies: ComputedRef<boolean>
  awaitsCopy: ComputedRef<boolean>
  applyOff: ComputedRef<boolean>
  applyBlock: ComputedRef<string | undefined>
  isPhone: Readonly<Ref<boolean>>
}

const ICONS: Readonly<Record<string, IconName>> = {
  history: 'history',
  undo: 'undo',
  redo: 'redo',
  duplicate: 'copy',
  openPage: 'globe',
  publish: 'upload',
  applyCopy: 'upload',
  unpublish: 'globe-off',
  cancel: 'x',
  delete: 'trash',
  discardCopy: 'trash',
}

/** The entries of the record header's "More" menus, and what choosing one does. */
export function useRecordMenus(source: UseRecordMenusOptions) {
  const { t } = useT()
  const phone = source.isPhone
  const transitionLayout = computed(() =>
    source.props.transitions === undefined
      ? undefined
      : layoutTransitions(source.props.transitions, source.props.workflow?.live),
  )
  const stepsBusy = computed(
    () =>
      source.props.saving ||
      source.props.gone === true ||
      (source.props.running !== null && source.props.running !== undefined),
  )

  function withIcon<T extends { value: string }>(item: T): T & { icon?: IconName } {
    if (item.value.startsWith('schedule:')) return { ...item, icon: 'calendar' }
    const step = source.props.transitions?.find((view) => item.value === `transition:${view.transition.name}`)
    const icon = step === undefined ? ICONS[item.value] : transitionIcon(step.transition, source.props.workflow?.live)
    return icon === undefined ? item : { ...item, icon }
  }

  const stepMenuItems = computed(() => [
    ...(transitionLayout.value?.more ?? []).map((view) => ({
      label: view.label,
      value: `transition:${view.transition.name}`,
      disabled: stepsBusy.value || !view.available,
      ...(view.available ? {} : { hint: view.reason }),
    })),
    ...(transitionLayout.value?.schedulable ?? []).map((view) => ({
      label: t('workflow.scheduleItem', { action: view.label }),
      value: `schedule:${view.transition.name}`,
      disabled: stepsBusy.value,
    })),
  ])
  const copyItems = computed(() =>
    source.props.copy?.canDiscard
      ? [
          {
            label: t('workingCopy.discard'),
            value: 'discardCopy',
            disabled: source.props.saving || source.props.gone,
            danger: true,
          },
        ]
      : [],
  )
  const publishFirst = computed(() =>
    source.props.transitions === undefined
      ? source.props.workflow !== undefined && source.props.canPublish && !source.props.published
      : source.props.transitions.some((view) => view.transition.to === source.props.workflow?.live && view.available),
  )

  const secondaryStep = computed(() => {
    const main = transitionLayout.value?.main
    return main !== undefined && main.transition.from.includes(source.props.workflow?.live ?? '') ? main : undefined
  })
  const unpublishes = computed(
    () =>
      source.props.transitions === undefined &&
      source.props.workflow !== undefined &&
      source.props.canPublish &&
      !publishFirst.value,
  )

  const historyItem = computed(() =>
    source.props.showHistory ? [{ label: t('revisions.open'), value: 'history', disabled: source.props.saving }] : [],
  )
  const duplicateItem = computed(() =>
    source.props.canDuplicate
      ? [
          {
            label: t('editor.duplicate'),
            value: 'duplicate',
            disabled: source.props.saving || source.props.duplicating,
          },
        ]
      : [],
  )
  const deleteItem = computed(() =>
    source.props.canDelete
      ? [
          {
            label: t('common.delete'),
            value: 'delete',
            disabled: source.props.saving || source.props.gone || source.props.deleting || !!source.props.deleteBlocked,
            danger: true,
            ...(source.props.deleteBlocked ? { hint: source.props.deleteBlocked } : {}),
          },
        ]
      : [],
  )
  const cancelItem = computed(() => ({
    label: source.props.canWrite ? t('common.cancel') : t('common.close'),
    value: 'cancel',
    disabled: source.props.saving,
  }))

  const cancelFolded = computed(
    () =>
      !phone.value &&
      source.folded.value.cancel &&
      (source.props.showHistory || source.props.canDuplicate || source.props.canDelete),
  )

  const foldedItems = computed(() => [
    ...(source.folded.value.history ? historyItem.value : []),
    ...(source.folded.value.steps && source.props.canWrite
      ? [
          { label: t('history.undo'), value: 'undo', disabled: source.props.saving || !source.props.canUndo },
          { label: t('history.redo'), value: 'redo', disabled: source.props.saving || !source.props.canRedo },
        ]
      : []),
    ...(source.folded.value.duplicate ? duplicateItem.value : []),
    ...(source.folded.value.open && source.props.publicUrl && online.value
      ? [{ label: t('editorStatus.openPage'), value: 'openPage' }]
      : []),
    ...(source.folded.value.secondary && secondaryStep.value
      ? [
          {
            label: secondaryStep.value.label,
            value: `transition:${secondaryStep.value.transition.name}`,
            disabled: stepsBusy.value || !secondaryStep.value.available,
            ...(secondaryStep.value.available ? {} : { hint: secondaryStep.value.reason }),
          },
        ]
      : []),
    ...(source.folded.value.secondary && unpublishes.value
      ? [{ label: t('common.unpublish'), value: 'unpublish', disabled: source.props.saving || source.props.gone }]
      : []),
    ...(cancelFolded.value ? [cancelItem.value] : []),
    ...(source.folded.value.delete ? deleteItem.value : []),
  ])

  const stepRunning = computed(() => {
    const name = source.props.running
    if (!name) return false
    return (
      stepMenuItems.value.some((item) => item.value === `transition:${name}`) ||
      (source.folded.value.secondary && secondaryStep.value?.transition.name === name)
    )
  })
  const moreBusy = computed(
    () =>
      source.props.duplicating ||
      source.props.deleting ||
      stepRunning.value ||
      (source.folded.value.secondary && !!source.props.stepping),
  )

  const moreMenu = computed(() => {
    if (phone.value) return []
    const steps = stepMenuItems.value.map((item, index) =>
      index === 0 && foldedItems.value.length > 0 ? { ...item, separatorBefore: true } : item,
    )
    return [...foldedItems.value, ...steps, ...copyItems.value].map(withIcon)
  })

  const online = computed(
    () =>
      !source.props.deliveryFailure &&
      deliveredOnline(source.props.delivery?.find((d) => d.locale === source.props.locale)),
  )

  const transitionItems = computed(() => [
    ...(source.props.transitions ?? []).map((view) => ({
      label: view.label,
      value: `transition:${view.transition.name}`,
      disabled: stepsBusy.value || !view.available,
      ...(view.available ? {} : { hint: view.reason }),
    })),
    ...(transitionLayout.value?.schedulable ?? []).map((view) => ({
      label: t('workflow.scheduleItem', { action: view.label }),
      value: `schedule:${view.transition.name}`,
      disabled: stepsBusy.value,
    })),
  ])

  const publishingValues = computed(
    () =>
      new Set([
        'publish',
        'applyCopy',
        ...(source.props.transitions ?? [])
          .filter((view) => view.transition.to === source.props.workflow?.live)
          .map((view) => `transition:${view.transition.name}`),
      ]),
  )

  function publishingFirst<T extends { value: string; disabled: boolean }>(items: T[]): T[] {
    const first = items.find((item) => publishingValues.value.has(item.value) && !item.disabled)
    return first === undefined ? items : [first, ...items.filter((item) => item !== first)]
  }

  const overflowItems = computed<MenuItem[]>(() => {
    const items = [
      ...(source.props.showHistory
        ? [{ label: t('revisions.open'), value: 'history', disabled: source.props.saving }]
        : []),
      ...(source.props.canWrite
        ? [
            { label: t('history.undo'), value: 'undo', disabled: source.props.saving || !source.props.canUndo },
            { label: t('history.redo'), value: 'redo', disabled: source.props.saving || !source.props.canRedo },
          ]
        : []),
      ...(source.props.canDuplicate
        ? [
            {
              label: t('editor.duplicate'),
              value: 'duplicate',
              disabled: source.props.saving || source.props.duplicating,
            },
          ]
        : []),
      ...transitionItems.value,
      ...(source.props.transitions === undefined && source.props.workflow && source.props.canPublish
        ? [
            source.props.published
              ? { label: t('common.unpublish'), value: 'unpublish', disabled: source.props.saving || source.props.gone }
              : {
                  label: t('common.publish'),
                  value: 'publish',
                  disabled: source.props.saving || source.props.publishBlocked || source.props.gone,
                },
          ]
        : []),
      ...(source.applies.value || source.awaitsCopy.value
        ? [
            {
              label: t('common.publish'),
              value: 'applyCopy',
              disabled: source.applyOff.value || source.props.copy?.applying === true,
              ...(source.applyBlock.value === undefined ? {} : { hint: source.applyBlock.value }),
            },
          ]
        : []),
      ...deleteItem.value,
      ...copyItems.value,
    ]
    return publishingFirst(items).map(withIcon)
  })

  const overflowHandlers: Record<string, () => void> = {
    history: () => source.emit('history'),
    undo: () => source.emit('undo'),
    redo: () => source.emit('redo'),
    duplicate: () => source.emit('duplicate'),
    cancel: () => source.emit('cancel'),
    delete: () => source.emit('delete'),
    publish: () => source.emit('publish'),
    unpublish: () => source.emit('unpublish'),
    applyCopy: () => source.emit('apply'),
    openPage: () => {
      window.open(source.props.publicUrl, '_blank', 'noopener')
    },
    discardCopy: () => source.emit('discard'),
  }

  const historyOnly = computed(() => source.props.showHistory && overflowItems.value.length === 1)

  function onOverflowSelect(value: string) {
    if (value.startsWith('transition:')) source.emit('transition', value.slice('transition:'.length))
    else if (value.startsWith('schedule:')) source.emit('schedule', value.slice('schedule:'.length))
    else overflowHandlers[value]?.()
  }

  return {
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
  }
}
