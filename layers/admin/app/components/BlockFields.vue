<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import { computed, nextTick, provide, readonly, ref } from 'vue'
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

const props = defineProps<{
  block: BlockRow
  def?: SerializedBlock
  locale: string
  aliasable?: boolean
  hideable?: boolean
  localized?: boolean
  disabled?: boolean

  errors?: { field?: string; message: string; path?: string[] }[]
}>()
const emit = defineEmits<{ update: [key: string, value: unknown]; 'update-alias': [value: string]; 'update-hidden': [hidden: boolean] }>()

const { t, lang } = useT()
const subFields = computed(() =>
  localizedSubFields(Object.fromEntries(Object.entries(props.def?.fields ?? {}).map(([k, v]) => [k, asFieldDef(v)])), props.localized),
)

const fieldErrors = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const e of props.errors ?? []) if (e.field && e.field in subFields.value && !e.path?.length) out[e.field] = e.message
  return out
})
const blockAlerts = computed(() =>
  (props.errors ?? []).filter((e) => (!e.field || !(e.field in subFields.value)) && !e.path?.length).map((e) => e.message),
)
const fieldRowErrors = computed(() => blockRowErrors(props.errors ?? []))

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
    <p ref="titleEl" class="block-fields__title" tabindex="-1">{{ resolveLocalized(def?.label, lang) ?? humanizeFieldName(block.type) }}</p>
    <p v-for="(msg, i) in blockAlerts" :key="i" class="block-fields__alert" role="alert">{{ msg }}</p>
    <KestrelUiField v-if="hideable || block.hidden === true" class="block-fields__visibility" :hint="t(hideable ? 'blocks.hiddenNote' : 'blocks.showOnlyNote')">
      <template #default="f">
        <KestrelUiSwitch
          :model-value="block.hidden !== true"
          :label="t('blocks.showOnSite')"
          :disabled="disabled"
          :aria-describedby="f['aria-describedby']"
          @update:model-value="onShownChange"
        />
      </template>
    </KestrelUiField>
    <KestrelUiField v-if="aliasable" :label="t('blocks.aliasLabel')" :hint="t('blocks.aliasHint')">
      <template #default="f">
        <KestrelUiTextInput
          :model-value="block.alias ?? ''"
          :disabled="disabled"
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
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .block-fields {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);

    &__title {
      @include mixins.focus-ring;
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      color: var(--k-text-secondary);
    }
    &__empty {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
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
