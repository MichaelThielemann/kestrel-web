<script setup lang="ts">
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import type { SaveConflict } from '../utils/save-conflict'
import type { UnseenRow } from './EditorConflictStatus.vue'
import { conflictValuePair } from '../utils/conflict-values'
import { blockConflictRows } from '../utils/conflict-blocks'
import { pluralRule } from '../utils/validation-text'
import { headingLabel } from '../utils/field-label'
import { strayItems } from '../utils/stray-note'
import { hasContent, straysBeyond, straysIn, type StrayValue } from '../utils/stray-values'
import fieldTypes from '#kestrel/field-types'
import CompareItems from './CompareItems.vue'
import { useT } from '#kestrel-admin/composables/useT'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useValueNames } from '#kestrel-admin/composables/useValueNames'

type Side = 'stored' | 'mine'

const props = defineProps<{
  conflict: SaveConflict
  fields: Record<string, SerializedField>
  values: Record<string, unknown>
  blocksField: string
  busy: boolean
  canRecreate: boolean
  hasRevisions: boolean
  workflow?: Workflow
  workingCopy?: 'live' | 'offline' | 'load' | 'published' | null
  baseUnknown?: boolean
  storedIsCopy?: boolean
  statusNow?: string
  file?: string
  bodyText?: string
  askText?: string
  goneFixText?: string
  nested?: boolean
}>()
const emit = defineEmits<{
  resolve: [mine: string[], mineBlocks: string[]]
  takeStored: []
  saveMine: []
  recreate: []
  close: []
}>()

const { t, lang } = useT()

const choices = ref<Record<string, Side | undefined>>({})
const confirmingMine = ref(false)
watch(
  () => props.conflict,
  () => {
    choices.value = {}
    confirmingMine.value = false
  },
)
const hintId = useId()
const keptId = useId()

function label(name: string): string {
  if (name === props.blocksField) return t('editor.conflictBlocks')
  return headingLabel(t, lang.value, name, props.fields[name])
}

const { schema } = useSchema()
const lookUp = useValueNames()
const contextOf = (name: string) => ({ name, lookUp, searched: schema.value?.search === true })
const pairOf = (name: string, stored: Record<string, unknown>) =>
  conflictValuePair(t, lang.value, props.fields[name], stored[name], props.values[name], contextOf(name))

const { blocks: blockDefinitions } = useBlocks()
const blockRows = computed(() => {
  const open = props.conflict
  if (open.kind !== 'overlap' || !open.blockChoices) return { choose: [], kept: [] }
  return blockConflictRows(
    t,
    lang.value,
    open.blockChoices,
    Object.fromEntries(blockDefinitions.value.map((def) => [def.name, def])),
    props.hasRevisions,
    props.workingCopy === 'load',
    lookUp,
  )
})

const storedOnly = computed(() => {
  const open = props.conflict
  if (open.kind !== 'overlap') return []
  const held = (values: Record<string, unknown>) =>
    straysIn(values, Object.keys(open.stored.values), props.blocksField, {
      fields: props.fields,
      blocks: blockDefinitions.value,
      fieldTypes,
    })
  return straysBeyond(held(open.stored.values).filter(hasContent), held(props.values))
})
const strayText = (of: (part: StrayValue) => boolean): string => strayItems(t, lang.value, storedOnly.value.filter(of))

const BLOCK_KEY = 'block:'
const allRows = computed(() => {
  const open = props.conflict
  if (open.kind !== 'overlap') return []
  return [
    ...open.fields.map((name) => ({
      name,
      label: label(name),
      ...pairOf(name, open.stored.values),
      strays: strayText(({ path }) => path[0] === name),
    })),
    ...blockRows.value.choose.map((row) => ({
      name: `${BLOCK_KEY}${row.id}`,
      label: row.label,
      stored: row.stored,
      mine: row.mine,
      difference: row.difference,
      items: [],
      strays: strayText(({ block }) => block === row.id),
    })),
  ]
})
const statusInfo = computed(() =>
  props.conflict.kind === 'overlap' && props.workflow ? props.conflict.status : undefined,
)
const rows = computed(() => allRows.value.filter((row) => row.name !== statusInfo.value?.field))
const statusRow = computed(() => allRows.value.find((row) => row.name === statusInfo.value?.field))
const unseen = computed<UnseenRow[]>(() => {
  const open = props.conflict
  if (open.kind !== 'overlap' || !statusInfo.value) return []
  return statusInfo.value.unseen.map((name) => ({
    name,
    label: label(name),
    value: name === props.blocksField ? t('editor.conflictUnseenBlocks') : pairOf(name, open.stored.values).stored,
  }))
})
const kept = computed(() => blockRows.value.kept)
const loading = computed(() => props.workingCopy === 'load')
const body = computed(() => {
  if (props.bodyText !== undefined) return props.bodyText
  if (props.file !== undefined) return t('mediaConflict.body', { name: props.file })
  if (props.workingCopy === 'published')
    return t(props.storedIsCopy ? 'workingCopy.publishedBody' : 'workingCopy.publishedBodyPage')
  if (props.workingCopy === 'load' && props.baseUnknown && rows.value.length) return t('workingCopy.loadDiffersBody')
  if (props.workingCopy === 'load')
    return t(
      rows.value.length && kept.value.length
        ? 'workingCopy.loadBodyMixed'
        : blockRows.value.choose.length
          ? 'workingCopy.loadBodyBlocks'
          : rows.value.length
            ? 'workingCopy.loadConflictBody'
            : 'workingCopy.loadBodyKept',
    )
  if (rows.value.length && kept.value.length) return t('editor.conflictBodyMixed')
  if (blockRows.value.choose.length) return t('editor.conflictBodyBlocks')
  if (props.workingCopy && rows.value.length) return t('workingCopy.conflictBody')
  return t(rows.value.length ? 'editor.conflictBody' : 'editor.conflictKeptBody')
})

const blocks = computed(() => props.conflict.kind === 'overlap' && props.conflict.blocks)
const affected = computed(() => {
  const open = props.conflict
  if (open.kind !== 'overlap') return ''
  return [...(open.blocks ? [t('editor.conflictBlocks')] : []), ...open.fields.map(label)].join(', ')
})
const openCount = computed(() => allRows.value.filter((row) => choices.value[row.name] === undefined).length)
const complete = computed(() => openCount.value === 0)
const hint = computed(() => {
  const ask =
    props.askText ?? t(blockRows.value.choose.length ? 'editor.conflictChooseHintBlocks' : 'editor.conflictChooseHint')
  return `${ask} ${t(pluralRule(lang.value, openCount.value) === 'one' ? 'editor.conflictOpenCount_one' : 'editor.conflictOpenCount', { n: openCount.value })}`
})

const title = computed(() => {
  if (props.conflict.kind === 'gone')
    return t(props.file !== undefined ? 'mediaConflict.goneTitle' : 'editor.conflictGoneTitle')
  if (props.workingCopy === 'load') return t('workingCopy.loadTitle')
  if (props.workingCopy && props.workingCopy !== 'published')
    return t(props.workingCopy === 'offline' ? 'workingCopy.conflictTitleOffline' : 'workingCopy.conflictTitle')
  return t(blocks.value ? 'editor.conflictBlocksTitle' : 'editor.conflictTitle')
})

const sides = computed(() => {
  if (props.workingCopy === 'published')
    return {
      stored: t(props.storedIsCopy ? 'workingCopy.conflictCopy' : 'workingCopy.conflictPage'),
      mine: t('workingCopy.conflictInput'),
    }
  if (props.workingCopy)
    return {
      stored: t(props.workingCopy === 'load' ? 'workingCopy.conflictDraft' : 'workingCopy.conflictPage'),
      mine: t('workingCopy.conflictCopy'),
    }
  return { stored: t('editor.conflictStoredValue'), mine: t('editor.conflictMyValue') }
})
const saveMineWord = computed(() =>
  t(
    props.workingCopy === 'load'
      ? 'workingCopy.load'
      : props.workingCopy === 'published'
        ? 'workingCopy.saveIntoCopy'
        : 'editor.conflictSaveMine',
  ),
)
const sideOptions = computed(() => [
  { value: 'stored', label: props.workingCopy ? sides.value.stored : t('editor.conflictTakeStored') },
  { value: 'mine', label: props.workingCopy ? sides.value.mine : t('editor.conflictTakeMine') },
])

function choose(name: string, value: string | string[] | null | undefined): void {
  if (value === 'stored' || value === 'mine') choices.value = { ...choices.value, [name]: value }
}

function apply(): void {
  const mine = allRows.value.filter((row) => choices.value[row.name] === 'mine').map((row) => row.name)
  emit(
    'resolve',
    mine.filter((name) => !name.startsWith(BLOCK_KEY)),
    mine.filter((name) => name.startsWith(BLOCK_KEY)).map((name) => name.slice(BLOCK_KEY.length)),
  )
}

function onOpen(open: boolean): void {
  if (!open && !props.busy) emit('close')
}
</script>

<template>
  <KestrelUiDialog
    :open="true"
    :title="title"
    :size="conflict.kind === 'gone' || blocks ? 'md' : 'lg'"
    :nested="nested"
    persistent
    @update:open="onOpen"
  >
    <div class="conflict">
      <KestrelUiAlert v-if="workingCopy === 'offline'" variant="warning">{{
        t('workingCopy.conflictOffline')
      }}</KestrelUiAlert>
      <template v-if="conflict.kind === 'gone'">
        <p>
          {{
            file !== undefined
              ? (bodyText ?? t('mediaConflict.goneBody', { name: file }))
              : t(canRecreate ? 'editor.conflictGoneBody' : 'editor.conflictGoneBodyNoCreate')
          }}
        </p>
        <KestrelUiFixLine v-if="file !== undefined" :fix="goneFixText ?? t('mediaConflict.goneFix')" />
      </template>
      <template v-else-if="blocks && confirmingMine">
        <p>{{ t('editor.conflictSaveMineConfirm', { fields: affected }) }}</p>
        <p>{{ t(hasRevisions ? 'editor.conflictSaveMineRevisions' : 'editor.conflictSaveMineNoRevisions') }}</p>
      </template>
      <template v-else-if="blocks && loading">
        <p>{{ t('workingCopy.loadReplaces', { fields: affected }) }}</p>
      </template>
      <template v-else-if="blocks">
        <p>{{ t('editor.conflictBlocksBody') }}</p>
        <p>{{ t('editor.conflictAffected', { fields: affected }) }}</p>
        <p v-if="storedOnly.length">{{ t('editor.conflictStrays') }}: {{ strayText(() => true) }}</p>
        <p>{{ t('editor.conflictBlocksChoice') }}</p>
      </template>
      <template v-else>
        <KestrelUiAlert v-if="statusNow" variant="info">{{
          t('editor.storedChangeStatus', { status: statusNow })
        }}</KestrelUiAlert>
        <p v-if="(rows.length || kept.length || !statusRow) && !(workingCopy && !rows.length && !kept.length)">
          {{ body }}
        </p>
        <h3 v-if="rows.length && kept.length" class="conflict__heading">{{ t('editor.conflictChooseHeading') }}</h3>
        <ul v-if="rows.length" class="conflict__fields">
          <li v-for="row in rows" :key="row.name" class="conflict__field">
            <p class="conflict__label">{{ row.label }}</p>
            <KestrelUiFactList
              class="conflict__values"
              labels="secondary"
              :layout="$slots.value ? 'columns' : undefined"
            >
              <template v-if="!row.items.length">
                <div>
                  <dt>{{ sides.stored }}</dt>
                  <dd class="conflict__text">
                    <slot name="value" :unit="row.name" side="stored">{{ row.stored }}</slot>
                  </dd>
                </div>
                <div>
                  <dt>{{ sides.mine }}</dt>
                  <dd class="conflict__text">
                    <slot name="value" :unit="row.name" side="mine">{{ row.mine }}</slot>
                  </dd>
                </div>
              </template>
              <template v-if="row.difference">
                <dt>{{ t('editor.conflictDiffersLabel') }}</dt>
                <dd>{{ row.difference }}</dd>
              </template>
              <template v-if="row.strays">
                <dt>{{ t('editor.conflictStrays') }}</dt>
                <dd>{{ row.strays }}</dd>
              </template>
            </KestrelUiFactList>
            <CompareItems
              v-if="row.items.length"
              :items="row.items"
              :stored-label="sides.stored"
              :mine-label="sides.mine"
            />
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
        <KestrelEditorConflictStatus
          v-if="statusRow && statusInfo && workflow"
          :status="statusInfo"
          :live="workflow.live"
          :label="statusRow.label"
          :stored-value="conflict.kind === 'overlap' ? conflict.stored.values[statusInfo.field] : undefined"
          :mine-value="values[statusInfo.field]"
          :stored-text="statusRow.stored"
          :mine-text="statusRow.mine"
          :unseen="unseen"
          :choice="choices[statusInfo.field]"
          :busy="busy"
          :class="{ 'conflict__status--after': rows.length }"
          @choose="choose(statusInfo.field, $event)"
        />
        <section
          v-if="kept.length"
          class="conflict__kept"
          :class="{ 'conflict__kept--after': rows.length }"
          :aria-labelledby="keptId"
        >
          <h3 :id="keptId" class="conflict__heading">{{ t('editor.conflictKeptHeading') }}</h3>
          <p v-if="rows.length" class="conflict__note">
            {{ t(loading ? 'workingCopy.loadKeptExplain' : 'editor.conflictKeptExplain') }}
          </p>
          <ul class="conflict__fields">
            <li v-for="row in kept" :key="row.id" class="conflict__field">
              <p class="conflict__kept-title">
                <span class="conflict__label">{{ row.label }}</span>
                <KestrelUiBadge variant="warning">{{ t('editor.conflictBlockKeptMarker') }}</KestrelUiBadge>
              </p>
              <p class="conflict__note">{{ row.note }}</p>
              <KestrelUiAlert v-if="row.loss" variant="warning" live="off">{{ row.loss }}</KestrelUiAlert>
            </li>
          </ul>
        </section>
      </template>
    </div>
    <template #footer>
      <div class="conflict__footer">
        <template v-if="blocks && confirmingMine">
          <KestrelUiButton variant="secondary" :disabled="busy" @click="confirmingMine = false">{{
            t('editor.conflictBack')
          }}</KestrelUiButton>
          <KestrelUiButton variant="danger-primary" :loading="busy" @click="emit('saveMine')">{{
            saveMineWord
          }}</KestrelUiButton>
        </template>
        <template v-else>
          <KestrelUiDialogCancel
            :alone="!blocks && conflict.kind !== 'overlap' && !(conflict.kind === 'gone' && canRecreate)"
            :disabled="busy"
            :label="
              t(
                loading
                  ? 'common.cancel'
                  : conflict.kind === 'gone' && file !== undefined
                    ? 'common.close'
                    : 'editor.conflictKeepEditing',
              )
            "
            @cancel="emit('close')"
          />
          <KestrelUiButton
            v-if="conflict.kind === 'gone' && canRecreate"
            variant="primary"
            :loading="busy"
            @click="emit('recreate')"
            >{{ t('editor.conflictRecreate') }}</KestrelUiButton
          >
          <KestrelUiButton v-else-if="blocks && loading" variant="primary" :disabled="busy" @click="emit('saveMine')">{{
            t('workingCopy.load')
          }}</KestrelUiButton>
          <template v-else-if="blocks">
            <KestrelUiButton variant="secondary" :disabled="busy" @click="emit('takeStored')">{{
              t('editor.conflictLoadStored')
            }}</KestrelUiButton>
            <KestrelUiButton variant="primary" :disabled="busy" @click="confirmingMine = true">{{
              saveMineWord
            }}</KestrelUiButton>
          </template>
          <template v-else-if="conflict.kind === 'overlap'">
            <p v-if="!complete" :id="hintId" class="conflict__hint">{{ hint }}</p>
            <KestrelUiButton
              variant="primary"
              :loading="busy"
              :disabled="!complete"
              :aria-describedby="complete ? undefined : hintId"
              @click="apply"
              >{{
                t(
                  workingCopy === 'offline'
                    ? 'workingCopy.conflictSaveAsVersion'
                    : workingCopy === 'load'
                      ? 'workingCopy.load'
                      : workingCopy === 'published'
                        ? 'workingCopy.saveIntoCopy'
                        : 'editor.conflictApply',
                )
              }}</KestrelUiButton
            >
          </template>
        </template>
      </div>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.conflict {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);

  p {
    margin: 0;
  }
}
.conflict__fields {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-8);
  margin: 0;
  padding: 0;
  list-style: none;
}
.conflict__field {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
}
.conflict__footer {
  flex: 1 1 auto;

  @include mixins.dialog-actions;
}
.conflict__hint {
  flex: 0 0 100%;
  order: -1;
  margin: 0;
  align-self: center;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  @media (max-width: 40rem) {
    flex: 0 0 auto;
  }
}
.conflict__text {
  white-space: pre-line;
}
.conflict__label {
  margin: 0;
  font-size: inherit;
  font-weight: var(--k-weight-bold);
}
.conflict__heading {
  margin: 0;
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-medium);
  color: var(--k-text-secondary);
}
.conflict__kept {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
}
.conflict__status--after,
.conflict__kept--after {
  margin-top: var(--k-space-4);
  padding-top: var(--k-space-12);
  border-top: 1px solid var(--k-border);
}
.conflict__kept-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-4);
}
.conflict__note {
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
</style>
