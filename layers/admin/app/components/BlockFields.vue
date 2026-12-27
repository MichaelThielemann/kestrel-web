<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { computed, nextTick, provide, readonly, ref, useId } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { BlockRow } from '../utils/block-tree'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { blockRowErrors, cloneDefault, withPropDefaults } from '../utils/edit-form'
import { besides } from '../utils/row-errors'
import { quietText } from '../utils/row-gaps'
import { blockImageSizesKey } from '../utils/media-crop'
import { pictureFieldCount, singlePictureSizesKey } from '../utils/picture-size'
import type { FieldSource } from '../utils/field-source'
import { fieldScopeKey } from '../utils/editor-form-context'
import { localizedSubFields } from '../utils/field-lang'
import { blockScopeKey } from '../composables/useEditFormValidation'
import { asFieldDef } from '#kestrel-admin/utils/edit-form'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { useHintRemoval } from '../composables/useHintRemoval'
import { useStrayLookup } from '../composables/useStrayLookup'
import { strayLabel } from '../utils/stray-note'
import type { StrayValue } from '../utils/stray-values'

const props = defineProps<{
  block: BlockRow
  def?: SerializedBlock
  locale: string
  aliasable?: boolean
  hideable?: boolean
  localized?: boolean
  source?: { locale: string; props: Record<string, unknown> }
  disabled?: boolean

  errors?: { field?: string; message: string; path?: string[]; alias?: true }[]
  gaps?: { field?: string; message: string; path?: string[] }[]

  position?: { canUp: boolean; canDown: boolean }
}>()
const emit = defineEmits<{
  update: [key: string, value: unknown]
  'update-alias': [value: string]
  'update-hidden': [hidden: boolean]
  move: [dir: -1 | 1]
  duplicate: []
  remove: []
}>()

const visibilityNoteId = useId()
const { t, lang } = useT()
const visibilityNote = computed(() => t(props.hideable ? 'blocks.hiddenNote' : 'blocks.showOnlyNote'))
const viewOnly = useViewOnly()
const icon = computed(() => props.def?.icon ?? 'layout-grid')
const title = computed(() => resolveLocalized(props.def?.label, lang.value) ?? humanizeFieldName(props.block.type))
const subFields = computed(() =>
  localizedSubFields(
    Object.fromEntries(Object.entries(props.def?.fields ?? {}).map(([k, v]) => [k, asFieldDef(v)])),
    props.localized,
  ),
)

const hasRows = (field: string) => subFields.value[field]?.type === 'repeater'
const fieldErrors = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const e of props.errors ?? [])
    if (e.field && e.field in subFields.value && (!e.path?.length || !hasRows(e.field)))
      out[e.field] = besides(out[e.field], e.message)
  return out
})
const aliasError = computed(() => (props.errors ?? []).find((e) => e.alias)?.message)
const blockAlerts = computed(() =>
  (props.errors ?? [])
    .filter((e) => !e.alias && (!e.field || !(e.field in subFields.value)) && !e.path?.length)
    .map((e) => e.message),
)
const showVisibility = computed(() => (props.hideable || props.block.hidden === true) && !viewOnly.value)
const fieldRowErrors = computed(() => blockRowErrors((props.errors ?? []).filter((e) => e.field && hasRows(e.field))))

const fieldGaps = computed<Record<string, string>>(() =>
  Object.fromEntries(
    (props.gaps ?? []).flatMap((mark) =>
      mark.field && mark.field in subFields.value && !mark.path?.length
        ? [[mark.field, quietText(t, mark.message)]]
        : [],
    ),
  ),
)
const fieldRowGaps = computed(() =>
  blockRowErrors((props.gaps ?? []).filter((mark) => mark.field && hasRows(mark.field))),
)

const blockLayout = computed(() => props.def?.fieldLayout)
const blockValues = computed(() => readonly(withPropDefaults(props.block.props, subFields.value)))
const fieldSource = computed<FieldSource | undefined>(() => {
  const source = props.source
  if (!source) return undefined
  const values = withPropDefaults(source.props, subFields.value)
  return { locale: source.locale, values, copy: (name) => emit('update', name, cloneDefault(values[name])) }
})
provide(fieldScopeKey, blockScopeKey(props.block.id))
const blockSizeNames = computed(() => props.def?.imageSizes?.map((size) => size.name) ?? [])
provide(blockImageSizesKey, blockSizeNames)
provide(
  singlePictureSizesKey,
  computed(() => (pictureFieldCount(subFields.value) === 1 ? blockSizeNames.value : null)),
)

const titleEl = ref<HTMLElement | null>(null)
const lookup = useStrayLookup()
const strays = computed(() => lookup.straysAt([], props.block.id))
const removedNote = ref('')
const removeHinted = useHintRemoval((message) => {
  removedNote.value = message
})
function removeStray(stray: StrayValue): void {
  removeHinted(
    strayLabel(t, stray),
    () => lookup.remove(stray),
    () => titleEl.value,
  )
}
function onHiddenChange(hidden: boolean): void {
  emit('update-hidden', hidden)
  if (!hidden && !props.hideable) void nextTick(() => titleEl.value?.focus())
}
</script>

<template>
  <div class="block-fields" :data-history-panel="block.id">
    <div class="block-fields__top">
      <div class="block-fields__head">
        <div class="block-fields__name">
          <span class="block-fields__tile" aria-hidden="true"><KestrelUiIcon :name="icon" /></span>
          <p ref="titleEl" class="block-fields__title" tabindex="-1">{{ title }}</p>
        </div>
        <KestrelUiBadge v-if="block.hidden === true" class="block-fields__hidden" icon="eye-off">{{
          t('blocks.hiddenMarker')
        }}</KestrelUiBadge>
      </div>
      <KestrelBlockFieldsToolbar
        v-if="position"
        :name="title"
        :can-up="position.canUp"
        :can-down="position.canDown"
        :hidden="block.hidden === true"
        :can-hide="showVisibility"
        :hint-on-hide="hideable"
        :visibility-note-id="visibilityNoteId"
        :visibility-note="visibilityNote"
        :disabled="disabled"
        @move="(dir) => emit('move', dir)"
        @duplicate="emit('duplicate')"
        @remove="emit('remove')"
        @update-hidden="onHiddenChange"
      />
    </div>
    <div class="block-fields__body">
      <slot name="notice" />
      <KestrelStrayValues v-if="strays.length" :parts="strays" :disabled="disabled" @remove="removeStray" />
      <KestrelUiLiveStatus :message="removedNote" />
      <p v-for="(msg, i) in blockAlerts" :key="i" class="block-fields__alert" role="alert">{{ msg }}</p>
      <p v-if="def?.offered === false && !viewOnly" class="block-fields__note">{{ t('blocks.notOfferedNote') }}</p>
      <p
        v-if="showVisibility"
        :id="visibilityNoteId"
        class="block-fields__note"
        :class="{ 'block-fields__note--described': hideable }"
      >
        {{ visibilityNote }}
      </p>
      <KestrelUiField v-if="viewOnly && (hideable || block.hidden === true)" :label="t('blocks.showOnSite')">
        <template #default="f">
          <KestrelUiTextInput
            :model-value="block.hidden === true ? t('switch.off') : t('switch.on')"
            readonly
            v-bind="f"
          />
        </template>
      </KestrelUiField>
      <KestrelBlockAlias
        v-if="aliasable"
        :alias="block.alias"
        :error="aliasError"
        :disabled="disabled"
        @update="(v) => emit('update-alias', v)"
      />
      <KestrelFieldDatetimeZoneNotice :fields="subFields" />
      <KestrelFieldLayout
        :layout="blockLayout"
        :fields="subFields"
        :values="blockValues"
        :errors="fieldErrors"
        :row-errors="fieldRowErrors"
        :gaps="fieldGaps"
        :row-gaps="fieldRowGaps"
        :locale="locale"
        :disabled="disabled"
        :source="fieldSource"
        @update="(key, value) => emit('update', key, value)"
      />
      <KestrelUiEmptyText v-if="!Object.keys(subFields).length" class="block-fields__empty">{{
        t('blocks.noFields')
      }}</KestrelUiEmptyText>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-fields {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-block-size: 0;

    &__top {
      position: sticky;
      inset-block-start: var(--editor-head-top, 0px);
      z-index: 1;
      flex: 0 0 auto;
      background: var(--k-bg-surface);
      border-bottom: var(--k-line) solid var(--k-border);
    }
    &__head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-8);
      box-sizing: border-box;
      min-height: var(--k-h-panel-head);
      padding: var(--k-space-4) var(--k-space-6) var(--k-space-4) var(--editor-pane-inset, var(--k-space-10));

      &:only-child {
        min-height: calc(var(--k-h-panel-head) - var(--k-line));
      }
    }
    &__name {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    &__tile {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      inline-size: var(--k-h-row);
      block-size: var(--k-h-row);
      border-radius: var(--k-radius-md);
      background: var(--k-accent-tint);
      color: var(--k-accent);

      .ui-icon {
        inline-size: var(--k-icon-md);
        block-size: var(--k-icon-md);
      }
    }
    &__hidden {
      flex: 0 0 auto;
      margin-inline-start: auto;
    }
    &__title {
      @include mixins.focus-ring;
      flex: 0 1 auto;
      margin: 0;
      min-width: 0;
      overflow-wrap: break-word;
      hyphens: auto;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text);
    }
    &__body {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      flex: 1 1 auto;
      min-block-size: 0;
      overflow-y: auto;
      scroll-padding-block: calc(var(--k-focus-width) + var(--k-focus-offset));
      padding: var(--k-space-8) var(--editor-pane-inset, var(--k-space-10)) var(--k-space-16);
    }
    &__note {
      margin: 0;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);

      &--described {
        @include mixins.sr-only;
      }
    }
    &__alert {
      margin: 0;
      padding: var(--k-space-6) var(--k-space-8);
      border: 1px solid var(--k-danger);
      border-radius: var(--k-radius-sm);
      color: var(--k-danger-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
