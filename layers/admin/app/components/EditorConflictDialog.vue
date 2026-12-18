<script setup lang="ts">
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { SaveConflict } from '../utils/save-conflict'
import { conflictValueText } from '../utils/conflict-values'
import { humanizeFieldName } from '../utils/humanize'
import { resolveLocalized } from '../utils/localized'
import { useT } from '#kestrel-admin/composables/useT'

type Side = 'stored' | 'mine'

const props = defineProps<{
  conflict: SaveConflict
  fields: Record<string, SerializedField>
  values: Record<string, unknown>
  blocksField: string
  busy: boolean
}>()
const emit = defineEmits<{ resolve: [mine: string[]]; takeStored: []; recreate: []; close: [] }>()

const { t, lang } = useT()

const choices = ref<Record<string, Side | undefined>>({})
watch(() => props.conflict, () => { choices.value = {} })

function label(name: string): string {
  if (name === props.blocksField) return t('editor.conflictBlocks')
  return resolveLocalized(props.fields[name]?.label, lang.value) ?? humanizeFieldName(name)
}

const rows = computed(() => {
  const open = props.conflict
  if (open.kind !== 'overlap') return []
  return open.fields.map((name) => ({
    name,
    label: label(name),
    stored: conflictValueText(t, lang.value, props.fields[name], open.stored.values[name]),
    mine: conflictValueText(t, lang.value, props.fields[name], props.values[name]),
  }))
})

const blocks = computed(() => props.conflict.kind === 'overlap' && props.conflict.blocks)
const affected = computed(() => {
  const open = props.conflict
  if (open.kind !== 'overlap') return ''
  return [...(open.blocks ? [t('editor.conflictBlocks')] : []), ...open.fields.map(label)].join(', ')
})
const complete = computed(() => rows.value.every((row) => choices.value[row.name] !== undefined))

const title = computed(() => {
  if (props.conflict.kind === 'gone') return t('editor.conflictGoneTitle')
  return t(blocks.value ? 'editor.conflictBlocksTitle' : 'editor.conflictTitle')
})

const sideOptions = computed(() => [
  { value: 'stored', label: t('editor.conflictTakeStored') },
  { value: 'mine', label: t('editor.conflictTakeMine') },
])

function choose(name: string, value: string | string[] | null | undefined): void {
  if (value === 'stored' || value === 'mine') choices.value = { ...choices.value, [name]: value }
}

function apply(): void {
  emit('resolve', rows.value.filter((row) => choices.value[row.name] === 'mine').map((row) => row.name))
}

function onOpen(open: boolean): void {
  if (!open) emit('close')
}
</script>

<template>
  <KestrelUiDialog :open="true" :title="title" size="lg" @update:open="onOpen">
    <div class="conflict">
      <template v-if="conflict.kind === 'gone'">
        <p>{{ t('editor.conflictGoneBody') }}</p>
      </template>
      <template v-else-if="blocks">
        <p>{{ t('editor.conflictBlocksBody') }}</p>
        <p>{{ t('editor.conflictAffected', { fields: affected }) }}</p>
        <p>{{ t(rows.length ? 'editor.conflictBlocksChoiceFields' : 'editor.conflictBlocksChoice') }}</p>
      </template>
      <template v-else>
        <p>{{ t('editor.conflictBody') }}</p>
        <ul class="conflict__fields">
          <li v-for="row in rows" :key="row.name" class="conflict__field">
            <p class="conflict__label">{{ row.label }}</p>
            <dl class="conflict__values">
              <dt>{{ t('editor.conflictStoredValue') }}</dt>
              <dd>{{ row.stored }}</dd>
              <dt>{{ t('editor.conflictMyValue') }}</dt>
              <dd>{{ row.mine }}</dd>
            </dl>
            <KestrelUiButtonGroup
              :model-value="choices[row.name] ?? null"
              :options="sideOptions"
              checkmark
              :aria-label="t('editor.conflictChoose', { field: row.label })"
              :disabled="busy"
              @update:model-value="choose(row.name, $event)"
            />
          </li>
        </ul>
      </template>
    </div>
    <template #footer>
      <KestrelUiButton variant="secondary" :disabled="busy" @click="emit('close')">{{ t('editor.conflictKeepEditing') }}</KestrelUiButton>
      <KestrelUiButton v-if="conflict.kind === 'gone'" variant="primary" :loading="busy" @click="emit('recreate')">{{ t('editor.conflictRecreate') }}</KestrelUiButton>
      <KestrelUiButton v-else-if="blocks" variant="danger" :disabled="busy" @click="emit('takeStored')">{{ t('editor.conflictLoadStored') }}</KestrelUiButton>
      <KestrelUiButton v-else variant="primary" :loading="busy" :disabled="!complete" @click="apply">{{ t('editor.conflictApply') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.conflict {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);

  p { margin: 0; }
}
.conflict__fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
.conflict__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.conflict__label {
  font-weight: var(--weight-bold);
}
.conflict__values {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin: 0;
  font-size: var(--text-sm);

  dt { color: var(--color-text-muted); }
  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
}
</style>
