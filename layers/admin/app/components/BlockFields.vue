<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { computed, nextTick, provide, readonly, ref, useId } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import type { BlockRow } from '../utils/block-tree'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { blockRowErrors } from '../utils/edit-form'
import { blockImageSizesKey } from '../utils/media-crop'
import { fieldScopeKey } from '../utils/editor-form-context'
import { localizedSubFields } from '../utils/field-lang'
import { blockScopeKey } from '../composables/useEditFormValidation'
import { asFieldDef } from '#kestrel-admin/utils/edit-form'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  block: BlockRow
  def?: SerializedBlock
  locale: string
  aliasable?: boolean
  hideable?: boolean
  localized?: boolean
  disabled?: boolean

  errors?: { field?: string; message: string; path?: string[] }[]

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
const visibilityLabelId = useId()
const { t, lang } = useT()
const visibilityNote = computed(() => t(props.hideable ? 'blocks.hiddenNote' : 'blocks.showOnlyNote'))
const viewOnly = useViewOnly()
const title = computed(() => resolveLocalized(props.def?.label, lang.value) ?? humanizeFieldName(props.block.type))
const subFields = computed(() =>
  localizedSubFields(Object.fromEntries(Object.entries(props.def?.fields ?? {}).map(([k, v]) => [k, asFieldDef(v)])), props.localized),
)

const hasRows = (field: string) => subFields.value[field]?.type === 'repeater'
const fieldErrors = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const e of props.errors ?? []) if (e.field && e.field in subFields.value && (!e.path?.length || !hasRows(e.field))) out[e.field] ??= e.message
  return out
})
const blockAlerts = computed(() =>
  (props.errors ?? []).filter((e) => (!e.field || !(e.field in subFields.value)) && !e.path?.length).map((e) => e.message),
)
const fieldRowErrors = computed(() => blockRowErrors((props.errors ?? []).filter((e) => e.field && hasRows(e.field))))

const blockLayout = computed(() => props.def?.fieldLayout)
const blockValues = computed(() => readonly(props.block.props))
provide(fieldScopeKey, blockScopeKey(props.block.id))
provide(blockImageSizesKey, computed(() => props.def?.imageSizes?.map((size) => size.name) ?? []))

const titleEl = ref<HTMLElement | null>(null)
function onShownChange(shown: boolean): void {
  emit('update-hidden', !shown)
  if (shown && !props.hideable) void nextTick(() => titleEl.value?.focus())
}
</script>

<template>
  <div class="block-fields">
    <div class="block-fields__head">
      <p ref="titleEl" class="block-fields__title" tabindex="-1">{{ title }}</p>
    </div>
    <KestrelBlockFieldsToolbar
      v-if="position"
      :name="title"
      :can-up="position.canUp"
      :can-down="position.canDown"
      :disabled="disabled"
      @move="(dir) => emit('move', dir)"
      @duplicate="emit('duplicate')"
      @remove="emit('remove')"
    />
    <div class="block-fields__body">
      <slot name="notice" />
      <p v-for="(msg, i) in blockAlerts" :key="i" class="block-fields__alert" role="alert">{{ msg }}</p>
      <KestrelUiField v-if="viewOnly && (hideable || block.hidden === true)" :label="t('blocks.showOnSite')">
        <template #default="f">
          <KestrelUiTextInput :model-value="block.hidden === true ? t('switch.off') : t('switch.on')" readonly v-bind="f" />
        </template>
      </KestrelUiField>
      <KestrelUiField v-else-if="hideable || block.hidden === true" class="block-fields__visibility">
        <div class="block-fields__switch">
          <span class="block-fields__switch-title">
            <span :id="visibilityLabelId">{{ t('blocks.showOnSite') }}</span>
            <KestrelUiFieldHelp v-if="hideable" :name="t('blocks.showOnSite')">{{ visibilityNote }}</KestrelUiFieldHelp>
          </span>
          <KestrelUiSwitch
            :model-value="block.hidden !== true"
            :label="t('blocks.showOnSite')"
            label-hidden
            :disabled="disabled"
            :aria-labelledby="visibilityLabelId"
            :aria-describedby="visibilityNoteId"
            @update:model-value="onShownChange"
          />
        </div>
        <p :id="visibilityNoteId" class="block-fields__note" :class="{ 'block-fields__note--described': hideable }">{{ visibilityNote }}</p>
      </KestrelUiField>
      <KestrelUiField v-if="aliasable" :label="t('blocks.aliasLabel')" :hint="viewOnly ? undefined : t('blocks.aliasHint')">
        <template #default="f">
          <KestrelUiTextInput
            :model-value="block.alias ?? ''"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            maxlength="200"
            v-bind="f"
            @update:model-value="(v) => emit('update-alias', v ?? '')"
          />
        </template>
      </KestrelUiField>
      <KestrelFieldDatetimeZoneNotice :fields="subFields" />
      <KestrelFieldLayout
        :layout="blockLayout"
        :fields="subFields"
        :values="blockValues"
        :errors="fieldErrors"
        :row-errors="fieldRowErrors"
        :locale="locale"
        :disabled="disabled"
        @update="(key, value) => emit('update', key, value)"
      />
      <p v-if="!Object.keys(subFields).length" class="block-fields__empty">{{ t('blocks.noFields') }}</p>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-fields {
    display: flex;
    flex-direction: column;

    &__head {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      min-height: var(--k-h-panel-head);
      padding: 0 var(--k-space-10);
    }
    &__title {
      @include mixins.focus-ring;
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text);
    }
    &__body {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      padding: var(--k-space-8) var(--k-space-10) var(--k-space-16);
      border-top: var(--k-line) solid var(--k-border);
    }
    &__empty {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
    &__switch {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);

      .ui-switch {
        flex: 1 1 auto;
      }
    }
    &__switch-title {
      flex: 1 1 auto;
      min-inline-size: 0;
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
