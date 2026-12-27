<script setup lang="ts">
import { computed, inject, provide, ref, toRef, useTemplateRef, type Component } from 'vue'
import { fieldComponentFor } from '../../utils/field-components/builtin'
import { resolveLocalized } from '../../utils/localized'
import { humanizeFieldName } from '../../utils/humanize'
import FieldUnsupported from './Unsupported.vue'
import { useHintRemoval } from '../../composables/useHintRemoval'
import { useStrayLookup } from '../../composables/useStrayLookup'
import { FIELD_CONTROLS } from '../../utils/go-to-place'
import { fieldLabel } from '../../utils/field-label'
import { strayLabel } from '../../utils/stray-note'
import { heldStrays, type StrayValue } from '../../utils/stray-values'
import type { FieldComponentProps } from '../../utils/field-component'
import { joinHints } from '../../utils/field-hint'
import { namedRules, patternDescriptions } from '../../utils/pattern-descriptions'
import { readsSiteZone } from '../../utils/kestrel/datetime-value'
import { siteZoneInHelpKey } from '../../utils/kestrel/zone-field'
import { fieldDescriptionKey } from '../../utils/field-description'
import { siteTimeZone } from '#kestrel-core/app/utils/field-date'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<FieldComponentProps & { describedBy?: string }>()
provide(fieldDescriptionKey, toRef(props, 'describedBy'))
const model = defineModel<unknown>()
const { t, lang } = useT()

const registered = computed(() => fieldComponentFor(props.field.type))
const storage = computed(() => (props.field.storageType ? fieldComponentFor(props.field.storageType) : undefined))
const component = computed(() => registered.value ?? storage.value ?? (FieldUnsupported as Component))
const fallback = computed(() => registered.value === undefined && storage.value !== undefined)

const label = computed(() => resolveLocalized(props.field.label, lang.value) ?? humanizeFieldName(props.name))
const siteZone = siteTimeZone()
const siteZoneInHelp = inject(siteZoneInHelpKey, null)
const zoneHint = computed(() =>
  siteZone.state === 'set' && siteZoneInHelp?.value && readsSiteZone(props.field)
    ? t('field.datetime.zone_hint', { zone: siteZone.name })
    : undefined,
)
const allowed = computed(() => [
  ...namedRules(props.field).map((rule) => t(`field.rule.${rule}_hint`)),
  ...patternDescriptions(props.field).map((text) => resolveLocalized(text, lang.value)),
])
const hint = computed(() => joinHints(resolveLocalized(props.field.hint, lang.value), ...allowed.value, zoneHint.value))

const lookup = useStrayLookup()
const strays = computed(() => lookup.straysAt(lookup.placeOf(props.name)))
const known = computed({
  get: () => heldStrays(strays.value).without(model.value),
  set: (next) => {
    model.value = heldStrays(strays.value).onto(next)
  },
})
const removed = ref('')
const removeHinted = useHintRemoval((message) => {
  removed.value = message
})
const notice = useTemplateRef<HTMLElement>('notice')
function removeStray(stray: StrayValue) {
  const cell = notice.value?.closest('[data-field-key]')
  removeHinted(
    strayLabel(t, stray),
    () => lookup.remove(stray),
    () => cell?.querySelector<HTMLElement>(FIELD_CONTROLS),
  )
}
</script>

<template>
  <div v-if="strays.length" ref="notice" class="field-strays">
    <KestrelStrayValues
      :parts="strays"
      :field="fieldLabel(t, lang, name, field)"
      :disabled="disabled"
      @remove="removeStray"
    />
  </div>
  <KestrelUiLiveStatus v-if="strays.length || removed" :message="removed" />
  <component
    :is="component"
    :id="id"
    v-model="known"
    :field="field"
    :name="label"
    :field-key="name"
    :hint="hint"
    :locale="locale"
    :error="error"
    :gap="gap"
    :row-errors="rowErrors"
    :row-gaps="rowGaps"
    :disabled="disabled"
    :zone="zone"
  />
  <p v-if="fallback" class="field-fallback-note" role="note">
    {{ t('field.customType.unregistered', { type: field.type }) }}
  </p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .field-strays {
    margin-block-end: var(--k-space-8);
  }
  .field-fallback-note {
    margin-block-start: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text-secondary);
  }
}
</style>
