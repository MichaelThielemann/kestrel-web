<script setup lang="ts">
import type { ImportChoice } from '#kestrel-admin/composables/useTransferImport'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { TransferMode, TransferReportItem } from '#kestrel-admin/types/api'

interface UndeclaredCounts {
  entries: number
  parts: number
  unhidden: number
}

const props = defineProps<{
  open: boolean
  mode: TransferMode
  choice: ImportChoice
  replaced: number
  replacements: readonly TransferReportItem[]
  areaOf: (area: string) => string
  broken: number
  hiddenBlocks: number
  undeclared?: (UndeclaredCounts & { inFile: { skip: UndeclaredCounts; overwrite: UndeclaredCounts } }) | null
  incomplete?: { skipped: number; skippedOverwrite: number; offline: number; offlineOverwrite: number } | null
  revisions: boolean
  busy: boolean
  error: DisplayText | null
  stale?: boolean
}>()
const emit = defineEmits<{ close: []; confirm: [] }>()

const { t } = useT()
const understood = ref(false)
const overwrites = computed(() => props.choice.conflictMode === 'overwrite' && props.replaced > 0)
const offline = computed(
  () =>
    (props.choice.conflictMode === 'overwrite' ? props.incomplete?.offlineOverwrite : props.incomplete?.offline) ?? 0,
)
const skipped = computed(
  () => props.incomplete?.[props.choice.conflictMode === 'overwrite' ? 'skippedOverwrite' : 'skipped'] ?? 0,
)
const plural = (key: string, n: number) => t(n === 1 ? `${key}_one` : `${key}_other`, { n })
function lossText(found: UndeclaredCounts, keys: { entries: string; parts: string }): string {
  const lost = `${plural(keys.entries, found.entries)} ${plural(keys.parts, found.parts)}`
  return found.unhidden > 0 ? `${lost} ${plural('transfer.confirm.undeclaredUnhidden', found.unhidden)}` : lost
}
const undeclaredTexts = computed(() => {
  const found = props.undeclared
  if (!found) return []
  const overwrite = props.choice.conflictMode === 'overwrite'
  const inFile = found.inFile[overwrite ? 'overwrite' : 'skip']
  const texts: string[] = []
  if (inFile.entries > 0)
    texts.push(
      props.choice.removeUndeclared
        ? lossText(inFile, {
            entries: 'transfer.confirm.undeclaredInFileRemoved',
            parts: 'transfer.confirm.undeclaredLeftOut',
          })
        : plural('transfer.confirm.undeclaredInFileSkipped', inFile.entries),
    )
  if (overwrite && found.entries > 0)
    texts.push(
      props.choice.removeUndeclared
        ? lossText(found, { entries: 'transfer.confirm.undeclaredRemoved', parts: 'transfer.confirm.undeclaredParts' })
        : plural('transfer.confirm.undeclaredSkipped', found.entries),
    )
  return texts
})
const incompleteCause = computed(() => {
  if (offline.value === 0) return plural('transfer.confirm.incompleteSkipped', skipped.value)
  if (skipped.value === 0) return plural('transfer.confirm.incompleteOffline', offline.value)
  return t('transfer.confirm.incompleteBoth', {
    total: offline.value + skipped.value,
    offline: plural('transfer.confirm.incompleteOfflinePart', offline.value),
    skipped: plural('transfer.confirm.incompleteSkippedPart', skipped.value),
  })
})

watch(
  () => props.open,
  (open) => {
    if (open) understood.value = false
  },
)

function onOpenChange(open: boolean) {
  if (!open && !props.busy) emit('close')
}
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('transfer.confirm.title')" :locked="busy" @update:open="onOpenChange">
    <div class="ui-dialog__stack">
      <KestrelUiAlert v-if="overwrites" variant="warning" live="off">
        <template #title>{{ plural('transfer.confirm.replaced', replaced) }}</template>
        {{ revisions ? t('transfer.confirm.replacedRevisions') : t('transfer.confirm.replacedLost') }}
        {{ t('transfer.confirm.parallelEditors') }}
      </KestrelUiAlert>
      <section
        v-if="overwrites && replacements.length"
        class="transfer-confirm__list"
        tabindex="0"
        :aria-label="t('transfer.confirm.replacedList')"
      >
        <h3 class="transfer-confirm__heading">{{ t('transfer.confirm.replacedList') }}</h3>
        <KestrelTransferEntryList
          :items="replacements"
          :total="replaced"
          :area-of="areaOf"
          :choice="choice"
          replacing
        />
      </section>
      <KestrelUiAlert v-if="choice.conflictMode === 'overwrite' && hiddenBlocks > 0" variant="warning" live="off">
        {{
          choice.removeHiddenBlocks
            ? plural('transfer.confirm.hiddenBlocksRemoved', hiddenBlocks)
            : plural('transfer.confirm.hiddenBlocksSkipped', hiddenBlocks)
        }}
      </KestrelUiAlert>
      <KestrelUiAlert v-for="text in undeclaredTexts" :key="text" variant="warning" live="off">{{
        text
      }}</KestrelUiAlert>
      <KestrelUiAlert v-if="broken > 0" variant="warning" live="off">
        {{
          choice.includeBroken
            ? plural('transfer.confirm.brokenIncluded', broken)
            : plural('transfer.confirm.brokenSkipped', broken)
        }}
      </KestrelUiAlert>
      <KestrelUiAlert v-if="offline + skipped > 0" variant="warning" live="off">
        <KestrelUiFailureLines :cause="incompleteCause" :fix="t('transfer.confirm.incomplete.fix')" />
      </KestrelUiAlert>
      <KestrelUiAlert v-if="mode === 'migration'" variant="warning" live="off">{{
        t('transfer.confirm.migrationStates')
      }}</KestrelUiAlert>
      <KestrelUiAlert v-if="mode === 'migration'" variant="info" live="off">{{
        t('transfer.confirm.migrationDates')
      }}</KestrelUiAlert>
      <p class="transfer-confirm__text">{{ t('transfer.confirm.notUndone') }}</p>
      <p class="transfer-confirm__text">{{ t('transfer.confirm.password') }}</p>
    </div>
    <template #footer>
      <KestrelUiAlert v-if="error" class="transfer-confirm__refusal" :variant="stale ? 'warning' : 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <label v-if="overwrites && !stale" class="transfer-confirm__tick">
        <KestrelUiCheckbox v-model="understood" :disabled="busy" />
        <span>{{ plural('transfer.confirm.tick', replaced) }}</span>
      </label>
      <KestrelUiDialogCancel
        :alone="stale"
        :disabled="busy"
        :label="stale ? t('common.close') : undefined"
        @cancel="emit('close')"
      />
      <KestrelUiButton
        v-if="!stale"
        :variant="overwrites ? 'danger-primary' : 'primary'"
        :disabled="overwrites && !understood"
        :loading="busy"
        @click="emit('confirm')"
        >{{ t('transfer.confirm.start') }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer-confirm__text {
    margin: 0;
  }

  .transfer-confirm__list {
    max-height: 240px;
    overflow-y: auto;
    padding: var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
  }

  .transfer-confirm__heading {
    margin: 0 0 var(--k-space-6);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-semibold);
  }

  .transfer-confirm__refusal {
    flex: 1 0 100%;
  }

  .transfer-confirm__tick {
    flex: 1 0 100%;
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-6);
  }
}
</style>
