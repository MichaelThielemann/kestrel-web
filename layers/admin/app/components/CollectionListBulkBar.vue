<script setup lang="ts">
import { computed } from 'vue'
import type { AdminTransition } from '#kestrel-admin/types/kestrel'
import type { SelectionScope } from '#kestrel-admin/composables/useListSelectAll'
import type { BulkAction } from '../utils/bulk-actions'
import { formatCount } from '../utils/count-format'
import { countMessage } from '../utils/count-message'
import type { FailureParts } from '../utils/display-text'
import { seesServerDetail } from '../utils/reason-text'
import { stepIcon, type BulkStep } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  count: number
  scope?: SelectionScope
  hasWorkflow: boolean
  canUpdate: boolean
  canDelete: boolean
  busy: boolean
  checking?: boolean
  steps?: readonly BulkStep[]
}>()
const emit = defineEmits<{ setStatus: [live: boolean]; step: [name: string]; delete: []; clear: []; selectAll: [] }>()

const { t, lang } = useT()
const clearShortcut = computed(() => ({ keys: 'Escape', label: t('media.selection.keyEscape') }))
const direct = computed(() => props.hasWorkflow && props.steps === undefined && props.canUpdate)
const number = (n: number) => formatCount(n, lang.value)
const label = computed(() => {
  const chosen = countMessage(t, 'selection.count', props.count)
  const elsewhere = props.scope?.elsewhere ?? 0
  if (elsewhere === 0) return chosen
  return elsewhere === props.count ? t('list.selectedAllElsewhere', { chosen }) : t('list.selectedElsewhere', { chosen, n: number(elsewhere) })
})
const reading = computed(() => props.scope?.all?.read !== undefined)

const tooLarge = (limit: SelectionScope['tooManyHere'], action: string | AdminTransition) => limit?.blocks(action) === true
const onEntries = computed(() => [
  ...(direct.value
    ? [
        { action: 'publish', key: 'publish', label: t('list.bulkPublish'), icon: 'upload' as const, run: () => emit('setStatus', true) },
        { action: 'unpublish', key: 'unpublish', label: t('list.bulkUnpublish'), icon: 'globe-off' as const, run: () => emit('setStatus', false) },
      ]
    : []),
  ...(props.steps ?? []).map((step) => ({
    action: step.transition,
    key: `step:${step.transition.name}`,
    label: step.label,
    icon: stepIcon(step),
    run: () => emit('step', step.transition.name),
  })),
  ...(props.canDelete ? [{ action: 'delete', key: 'delete', label: t('list.bulkDelete'), icon: 'trash' as const, danger: true, loading: props.checking === true, run: () => emit('delete') }] : []),
].map((entry) => ({ ...entry, disabled: tooLarge(props.scope?.tooManyHere, entry.action) || tooLarge(props.scope?.tooManyChosen, entry.action) })))

const selectAll = computed<BulkAction[]>(() => {
  const all = props.scope?.all
  if (all === undefined) return []
  const n = number(all.hits)
  return [{
    key: 'select-all', label: t('list.selectAllHits', { n }), short: { label: t('list.selectAllHitsShort', { n }), name: t('list.selectAllHits', { n }) }, icon: 'check', beside: true,
    ...(all.read === undefined ? {} : { loading: true, progress: t('list.selectAllProgress', { done: number(all.read), total: n }) }),
    run: () => emit('selectAll'),
  }]
})
const actions = computed<BulkAction[]>(() => [...selectAll.value, ...onEntries.value])

const notes = computed<FailureParts[]>(() => {
  const { tooMany, tooManyChosen, tooManyHere } = props.scope ?? {}
  const blocked = onEntries.value.filter((entry) => tooLarge(tooManyHere, entry.action)).map((entry) => t('list.stateQuoted', { state: entry.label }))
  return [
    ...(tooMany === undefined ? [] : [{ message: t('reason.listSelection.too-many-hits', { hits: number(tooMany.hits), most: number(tooMany.most) }), fix: t(seesServerDetail() ? 'reason.listSelection.too-many-hits.adminFix' : 'reason.listSelection.too-many-hits.fix', { most: number(tooMany.most) }) }]),
    ...(tooManyChosen === undefined ? [] : [{ message: t('reason.listSelection.too-many-chosen', { most: number(tooManyChosen.most), n: number(props.count) }), fix: t('reason.listSelection.too-many-chosen.fix', { over: number(props.count - tooManyChosen.most) }) }]),
    ...(tooManyHere === undefined || blocked.length === 0 ? [] : [{ message: t('reason.listSelection.too-many-here', { actions: blocked.join(', '), most: number(tooManyHere.most), n: number(props.count) }), fix: t(seesServerDetail() ? 'reason.listSelection.too-many-here.adminFix' : 'reason.listSelection.too-many-here.fix') }]),
  ]
})
</script>

<template>
  <KestrelUiBulkBar :label="label" :busy="busy || reading" :actions="actions" :clear-shortcut="clearShortcut" @clear="emit('clear')">
    <template v-if="notes.length" #note>
      <KestrelUiNoteLine v-for="note in notes" :key="note.message" tone="info" as="div" size="sm"><KestrelUiMessageLines :text="note" /></KestrelUiNoteLine>
    </template>
  </KestrelUiBulkBar>
</template>
