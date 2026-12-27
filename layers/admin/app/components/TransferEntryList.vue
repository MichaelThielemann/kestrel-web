<script setup lang="ts">
import { preparePatterns } from '../composables/usePatternEngine'
import { ruleMatcher } from '../utils/rule-matcher'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useT } from '#kestrel-admin/composables/useT'
import type { TransferNote, TransferReportItem } from '#kestrel-admin/types/api'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import {
  type ImportOptions,
  brokenPlaces,
  brokenTargets,
  contentArea,
  incompleteLine,
  lostItsRun,
  lostWhileLinking,
  plannedOut,
  transferEntryReason,
  transferServerText,
} from '#kestrel-admin/utils/transfer'
import { statusChoices, statusLabel } from '#kestrel-admin/utils/workflow-status'
import { withServerTextForManagers } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { saidName } from '#kestrel-admin/utils/upload-names'
import { importedCorrections, isCorrectedNote } from '#kestrel-admin/utils/reported-corrections'

const props = defineProps<{
  items: readonly TransferReportItem[]
  total: number
  areaOf: (area: string) => string
  replacing?: boolean
  choice?: ImportOptions
  all?: boolean
  correctedOnly?: boolean
  linkTo?: (item: TransferReportItem) => string | undefined
}>()

const { t, lang } = useT()
const { blocks } = useBlocks()
const { collections } = useCollections()
const SHOWN = 50

const shown = computed(() => (props.all ? props.items : props.items.slice(0, SHOWN)))

function areaKey(item: TransferReportItem): string {
  return item.area === 'content' && item.collection !== null ? contentArea(item.collection) : item.area
}

function single(item: TransferReportItem): boolean {
  return (
    item.label === null && collections.value.some((entry) => entry.name === item.collection && entry.mode === 'single')
  )
}

function title(item: TransferReportItem): string {
  const label =
    (item.label === null ? null : saidName(item.label)) ??
    (single(item) ? props.areaOf(areaKey(item)) : t('transfer.entry.untitled'))
  return item.locale === null ? label : `${label} (${item.locale.toUpperCase()})`
}

function labelsOf(item: TransferReportItem) {
  const fields = collections.value.find((entry) => entry.name === item.collection)?.fields
  return (field: string) => resolveLocalized(fields?.[field]?.label, lang.value)
}

function reasonOf(item: TransferReportItem): DisplayText {
  const reason = transferEntryReason(
    item,
    t,
    props.areaOf(areaKey(item)),
    labelsOf(item),
    props.replacing,
    props.choice,
  )
  return typeof reason === 'string' ? withServerTextForManagers(t, reason, transferServerText(item)) : reason
}

function statusName(item: TransferReportItem, value: string): string {
  const collection = collections.value.find((entry) => entry.name === item.collection)
  return statusLabel(collection === undefined ? [] : statusChoices(collection, (key) => t(key)), value, lang.value)
}

function incomplete(item: TransferReportItem): string | null {
  const fields = collections.value.find((entry) => entry.name === item.collection)?.fields ?? {}
  void preparePatterns(fields, blocks.value)
  void ruleMatcher.value
  return incompleteLine(
    item,
    t,
    lang.value,
    { fields, blocks: blocks.value },
    (value) => statusName(item, value),
    props.choice,
  )
}

function hasReason(item: TransferReportItem): boolean {
  if (item.reason === 'incomplete' && incomplete(item) !== null) return false
  if (item.reason === 'hidden-blocks' && hiddenBlocks(item) !== null) return false
  if ((item.reason === 'text-kept' || item.reason === 'framing-kept') && item.notes.length > 0) return false
  if (
    item.outcome === 'failed' ||
    item.outcome === 'skipped' ||
    lostItsRun(item) ||
    plannedOut(item, props.replacing ? undefined : props.choice) !== null
  )
    return true
  return (
    item.outcome === null &&
    (item.check === 'invalid' ||
      item.check === 'conflict' ||
      item.check === 'changed' ||
      brokenTargets(item).length > 0)
  )
}

function importedBroken(item: TransferReportItem): boolean {
  return (item.outcome === 'created' || item.outcome === 'updated') && brokenTargets(item).length > 0
}

function brokenAt(item: TransferReportItem): string | null {
  const places = brokenPlaces(item, labelsOf(item), props.replacing ? undefined : props.choice)
  return places.length === 0 ? null : t('transfer.entry.brokenPlaces', { places: places.join(', ') })
}

function hiddenBlocks(item: TransferReportItem): string | null {
  const counts = item.problems.hiddenBlocks ?? []
  if (counts.length === 0) return null
  const kept = item.reason === 'hidden-blocks'
  if (counts.some((entry) => entry.count === null))
    return t(kept ? 'transfer.entry.hiddenBlocksUnknownKept' : 'transfer.entry.hiddenBlocksUnknown')
  const n = counts.reduce((sum, entry) => sum + (entry.count ?? 0), 0)
  if (kept) return t(n === 1 ? 'transfer.entry.hiddenBlocksKept_one' : 'transfer.entry.hiddenBlocksKept_other', { n })
  return t(n === 1 ? 'transfer.entry.hiddenBlocks_one' : 'transfer.entry.hiddenBlocks_other', { n })
}

function undeclaredInFile(item: TransferReportItem): string | null {
  const found = item.problems.undeclaredInFile
  if (found === undefined) return null
  if (item.outcome === 'skipped' && item.reason !== 'undeclared-in-file') return null
  const imported =
    item.outcome === 'created' ||
    item.outcome === 'updated' ||
    (item.outcome === null && props.choice?.removeUndeclared === true)
  const n = found.total
  const left = item.outcome === null ? 'undeclaredLeavingOut' : 'undeclaredLeftOut'
  const said = t(`transfer.entry.${imported ? left : 'undeclaredInFile'}_${n === 1 ? 'one' : 'other'}`, { n })
  if (!imported || found.unhidden === 0) return said
  return `${said} ${t(`transfer.confirm.undeclaredUnhidden_${found.unhidden === 1 ? 'one' : 'other'}`, { n: found.unhidden })}`
}

function corrected(item: TransferReportItem): DisplayText | null {
  const fields = collections.value.find((entry) => entry.name === item.collection)?.fields ?? {}
  return importedCorrections(
    t,
    lang.value,
    item,
    { fields, blocks: blocks.value },
    props.correctedOnly ? '' : undefined,
  )
}

function shownNotes(item: TransferReportItem): readonly TransferNote[] {
  const worded = item.notes.filter((note) => !isCorrectedNote(note))
  return incomplete(item) === null ? worded : worded.filter((note) => note.reason !== 'incomplete')
}

const MEDIA_TEXTS: Record<string, string> = {
  alt: 'mediaViewer.alt',
  title: 'mediaViewer.titleLabel',
  description: 'mediaViewer.descriptionLabel',
}

function noteText(item: TransferReportItem, note: TransferNote): string {
  const mediaText = MEDIA_TEXTS[note.field ?? '']
  if (note.reason === 'text-kept' && mediaText !== undefined)
    return t('transfer.note.textKept', { field: t(mediaText), value: note.value ?? '', written: note.written ?? '' })
  if (note.reason === 'framing-kept') return t('transfer.reason.framing-kept')
  if (note.reason !== 'state-not-kept' && note.reason !== 'incomplete') return t('transfer.note.other')
  const name = (value: string | undefined) =>
    value === undefined ? t('transfer.entry.unknownState') : statusName(item, value)
  return t(note.reason === 'incomplete' ? 'transfer.note.incomplete' : 'transfer.note.stateNotKept', {
    value: name(note.value),
    written: name(note.written),
  })
}
</script>

<template>
  <KestrelUiRowList class="transfer-entries">
    <li v-for="item in shown" :key="item.entry" class="transfer-entries__item">
      <span class="transfer-entries__head">
        <span class="transfer-entries__title" :lang="item.locale ?? undefined"
          ><KestrelUiPlaceLink v-if="linkTo?.(item)" :href="linkTo(item)">{{ title(item) }}</KestrelUiPlaceLink
          ><template v-else>{{ title(item) }}</template></span
        >
        <span class="transfer-entries__area">{{ areaOf(areaKey(item)) }}</span>
      </span>
      <div v-if="hasReason(item)" class="transfer-entries__reason">
        <KestrelUiMessageLines :text="reasonOf(item)" :subject="title(item)" />
      </div>
      <KestrelUiFixLine
        v-if="lostItsRun(item) && item.outcome !== null"
        :fix="t(lostWhileLinking(item) ? 'transfer.reason.links-no-outcome.fix' : 'transfer.reason.no-outcome.fix')"
        as="span"
      />
      <span v-if="importedBroken(item)" class="transfer-entries__reason">{{ t('transfer.entry.brokenImported') }}</span>
      <span v-if="brokenAt(item)" class="transfer-entries__reason">{{ brokenAt(item) }}</span>
      <span v-if="undeclaredInFile(item)" class="transfer-entries__reason">{{ undeclaredInFile(item) }}</span>
      <span v-if="hiddenBlocks(item)" class="transfer-entries__reason">{{ hiddenBlocks(item) }}</span>
      <span v-if="incomplete(item)" class="transfer-entries__reason">{{ incomplete(item) }}</span>
      <span v-for="(note, i) in shownNotes(item)" :key="i" class="transfer-entries__reason">{{
        noteText(item, note)
      }}</span>
      <div v-if="corrected(item)" class="transfer-entries__reason">
        <KestrelUiMessageLines :text="corrected(item)!" />
      </div>
      <KestrelUiFixLine
        v-if="item.notes.some((note) => note.reason === 'text-kept')"
        :fix="t('transfer.note.textKept.fix')"
        as="span"
      />
      <KestrelUiFixLine
        v-if="item.notes.some((note) => note.reason === 'framing-kept')"
        :fix="t('transfer.note.framingKept.fix')"
        as="span"
      />
    </li>
  </KestrelUiRowList>
  <p v-if="total > shown.length" class="transfer-entries__more">
    <slot name="more">{{ t('transfer.entry.more', { n: total - shown.length }) }}</slot>
  </p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer-entries {
    display: flex;
    flex-direction: column;
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);

    &__heading {
      margin: var(--k-space-4) 0 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
    }

    &__item {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      padding: var(--k-space-6) var(--k-space-8);
    }

    &__head {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-2) var(--k-space-8);
      align-items: baseline;
    }

    &__title {
      min-width: 0;
      font-weight: var(--k-weight-semibold);
      overflow-wrap: break-word;
      hyphens: auto;
    }

    &__area,
    &__more {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__reason {
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__more {
      margin: 0;
    }
  }
}
</style>
