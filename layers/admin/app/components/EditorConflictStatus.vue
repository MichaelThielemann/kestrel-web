<script setup lang="ts">
import type { StatusConflict } from '../utils/save-conflict'
import { useT } from '#kestrel-admin/composables/useT'

type Side = 'stored' | 'mine'

/** One field stored meanwhile that a publish puts live, as the dialog names it. */
export interface UnseenRow {
  name: string
  label: string
  value: string
}

const props = defineProps<{
  status: StatusConflict
  live: string
  label: string
  storedValue: unknown
  mineValue: unknown
  storedText: string
  mineText: string
  unseen: readonly UnseenRow[]
  choice: Side | undefined
  busy: boolean
}>()
const emit = defineEmits<{ choose: [side: Side] }>()

const { t } = useT()
const labelId = useId()

const storedLive = computed(() => props.storedValue === props.live)
const body = computed(() => {
  if (props.status.reason === 'publishing') return t('editor.conflictPublishUnseenBody')
  if (storedLive.value) return t('editor.conflictStatusPublishedBody')
  if (props.status.loaded === props.live) return t('editor.conflictStatusUnpublishedBody')
  return t('editor.conflictStatusChangedBody')
})

function effect(value: unknown): string {
  const goesLive = value === props.live
  if (storedLive.value) return t(goesLive ? 'editor.conflictStatusStaysLive' : 'editor.conflictStatusGoesOffline')
  return t(goesLive ? 'editor.conflictStatusGoesLive' : 'editor.conflictStatusStaysOffline')
}

const mineTerm = computed(() => t(props.mineValue === props.status.loaded ? 'editor.conflictStatusLoaded' : 'editor.conflictMyValue'))
const options = computed(() => [
  { value: 'stored', label: props.storedText },
  { value: 'mine', label: props.mineText },
])

function choose(value: string | string[] | null | undefined): void {
  if (value === 'stored' || value === 'mine') emit('choose', value)
}
</script>

<template>
  <section class="conflict-status" :aria-labelledby="labelId">
    <p>{{ body }}</p>
    <dl v-if="unseen.length" class="conflict-status__pairs conflict-status__unseen">
      <template v-for="row in unseen" :key="row.name">
        <dt>{{ row.label }}</dt>
        <dd>{{ row.value }}</dd>
      </template>
    </dl>
    <p :id="labelId" class="conflict-status__label">{{ label }}</p>
    <dl class="conflict-status__pairs">
      <dt>{{ t('editor.conflictStatusStored') }}</dt>
      <dd>{{ storedText }}<span class="conflict-status__effect">{{ effect(storedValue) }}</span></dd>
      <dt>{{ mineTerm }}</dt>
      <dd>{{ mineText }}<span class="conflict-status__effect">{{ effect(mineValue) }}</span></dd>
    </dl>
    <KestrelUiButtonGroup
      :model-value="choice ?? null"
      :options="options"
      checkmark
      :aria-label="t('editor.conflictStatusChoose')"
      :disabled="busy"
      @update:model-value="choose"
    />
  </section>
</template>

<style lang="scss" scoped>
.conflict-status {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);

  p { margin: 0; }
}
.conflict-status__label {
  font-weight: var(--k-weight-bold);
}
.conflict-status__pairs {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--k-space-4) var(--k-space-8);
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  dt { color: var(--k-text-secondary); }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
}
.conflict-status__unseen {
  padding: var(--k-space-6) var(--k-space-8);
  border-inline-start: var(--k-line) solid var(--k-border);
}
.conflict-status__effect {
  display: block;
  color: var(--k-text-secondary);
}
</style>
