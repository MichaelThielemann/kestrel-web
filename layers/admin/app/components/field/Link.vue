<script setup lang="ts">
import { computed, onUnmounted, useId, watch } from 'vue'
import UiField from '../ui/Field.vue'
import UiButton from '../ui/Button.vue'
import UiButtonGroup from '../ui/ButtonGroup.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiIcon from '../ui/Icon.vue'
import LinkInternalPicker from './LinkInternalPicker.vue'
import LinkSettings from './LinkSettings.vue'
import LinkOpen from './LinkOpen.vue'
import UiLiveStatus from '../ui/LiveStatus.vue'
import { mailtoHref, telHref } from '#kestrel-core/app/utils/link-url'
import { useLinkField, type LinkDraft } from '../../composables/useLinkField'
import { useHeldInput } from '#kestrel-admin/composables/useHeldInput'
import { useCorrectedInput } from '#kestrel-admin/composables/useCorrectedInput'
import { linkCorrection } from '../../utils/link-correction'
import { useLinkWarning } from '../../composables/useLinkWarning'
import type { IconName } from '../../utils/icons'
import type { FieldComponentProps } from '../../utils/field-component'
import { contentLang } from '../../utils/field-lang'
import { fieldIs, type LinkType, type LinkValue } from '#kestrel-admin/types/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const ALL: LinkType[] = ['external', 'email', 'tel', 'internal']
const SEGMENT_ORDER: LinkType[] = ['internal', 'external', 'email', 'tel']
const TYPE_KEYS: Record<LinkType, string> = {
  internal: 'field.link.type_internal',
  external: 'field.link.type_url',
  email: 'field.link.type_email',
  tel: 'field.link.type_phone',
}

const { t } = useT()
const viewOnly = useViewOnly()
const props = defineProps<FieldComponentProps>()
const model = defineModel<LinkValue | null>()

const required = computed(() => !!props.field.required)
const lang = computed(() => contentLang(props.field, props.locale))
const allowed = computed<LinkType[]>(() => {
  const field = props.field
  return fieldIs(field, 'link') ? (field.options?.types ?? ALL) : ALL
})
const internalCollections = computed(() => {
  const field = props.field
  return fieldIs(field, 'link') ? field.options?.collections : undefined
})

const {
  currentType,
  typeModel,
  url,
  email,
  tel,
  label,
  collection,
  recordId,
  hash,
  unaddressed,
  snapshot,
  restore,
  reseed,
} = useLinkField(model, allowed)

const typedUrl = useCorrectedInput(url, linkCorrection('url'))
const typedEmail = useCorrectedInput(email, linkCorrection('email'))
const typedTel = useCorrectedInput(tel, linkCorrection('tel'))
const note = computed(
  () =>
    ({ external: typedUrl, email: typedEmail, tel: typedTel, internal: null })[currentType.value]?.note.value ?? null,
)

const {
  warning: ownWarning,
  announcement,
  typed,
  leave,
  loss,
} = useLinkWarning({ type: currentType, email, tel, unaddressed, viewOnly, name: () => props.name })
const warning = computed(() => ownWarning.value || props.gap)

function clearAddress(event: MouseEvent, empty: () => void): void {
  const wrap = event.currentTarget instanceof HTMLElement ? event.currentTarget.closest('.ui-link__text-wrap') : null
  empty()
  leave()
  wrap?.querySelector('input')?.focus()
}

let tabbed = false
let refocus: ReturnType<typeof setTimeout> | undefined

function leaveAddress(event: Event, typedInput: { leave: () => void }, address: () => string): void {
  typedInput.leave()
  const wrap = event.target instanceof HTMLElement ? event.target.closest('.ui-link__text-wrap') : null
  if (!tabbed || address() !== '') return
  tabbed = false
  refocus = setTimeout(() => wrap?.querySelector<HTMLElement>('.ui-link-settings__trigger')?.focus(), 0)
}
onUnmounted(() => clearTimeout(refocus))

const hold = useHeldInput<LinkDraft>(
  () => props.fieldKey,
  () => props.name,
  undefined,
  {
    passes: true,
    value: () => model.value,
    read: () =>
      unaddressed.value === null
        ? null
        : {
            draft: snapshot(),
            text: unaddressed.value === 'text' ? label.value : hash.value,
            loss: loss(),
            untilSaved: unaddressed.value === 'dropped',
          },
    restore,
    reset: () => reseed(model.value),
  },
)
watch(unaddressed, (lost) => hold(lost !== null))

const openTarget = computed<{ href: string; icon: IconName; newTab?: boolean } | null>(() => {
  if (currentType.value === 'external' && /^(https?:\/\/|\/(?![/\\]))/i.test(url.value))
    return { href: url.value, icon: 'external-link', newTab: true }
  if (currentType.value === 'email' && email.value) return { href: mailtoHref(email.value), icon: 'message-square' }
  if (currentType.value === 'tel' && tel.value) return { href: telHref(tel.value), icon: 'smartphone' }
  return null
})

const textLabelId = useId()
const anchorLabelId = useId()
const shownAnchor = computed(() => (currentType.value === 'tel' || currentType.value === 'email' ? '' : hash.value))

const hasSettings = computed(() => label.value !== '' || (currentType.value === 'internal' && hash.value !== ''))
const typeOptions = computed(() =>
  SEGMENT_ORDER.filter((ltype) => allowed.value.includes(ltype)).map((ltype) => ({
    value: ltype,
    label: t(TYPE_KEYS[ltype]),
  })),
)
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="error" :warning="warning" :required="required" :note="note">
    <template #default="f">
      <UiButtonGroup
        v-if="typeOptions.length > 1 && !viewOnly"
        v-model="typeModel"
        class="ui-link__type"
        block
        :options="typeOptions"
        :disabled="disabled"
        :aria-label="t('field.link.link_type')"
      />
      <div class="ui-link__row">
        <div v-if="currentType === 'external'" class="ui-link__text-wrap">
          <UiTextInput
            v-model="url"
            type="text"
            inputmode="url"
            autocomplete="url"
            spellcheck="false"
            autocapitalize="off"
            autocorrect="off"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            :placeholder="t('field.link.url_placeholder')"
            v-bind="f"
            @change="leaveAddress($event, typedUrl, () => url)"
            @keydown="tabbed = $event.key === 'Tab' && !$event.shiftKey"
            @input="typed"
            @blur="leave"
          />
          <div class="ui-link__text-suffix">
            <LinkOpen v-if="viewOnly && openTarget" v-bind="openTarget" :name="name" />
            <UiButton
              v-if="url && !viewOnly"
              variant="icon"
              class="ui-link__text-clear"
              :disabled="disabled"
              :aria-label="t('field.link.clear')"
              @click="clearAddress($event, () => (url = ''))"
              ><UiIcon name="x" :size="14"
            /></UiButton>
            <LinkSettings
              v-if="!viewOnly"
              v-model:hash="hash"
              v-model:label="label"
              :current-type="currentType"
              :disabled="disabled"
              :active="hasSettings"
              :lang="lang"
            />
          </div>
        </div>
        <div v-else-if="currentType === 'email'" class="ui-link__text-wrap">
          <UiTextInput
            v-model="email"
            type="text"
            inputmode="email"
            autocomplete="email"
            spellcheck="false"
            autocapitalize="off"
            autocorrect="off"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            v-bind="f"
            @change="leaveAddress($event, typedEmail, () => email)"
            @keydown="tabbed = $event.key === 'Tab' && !$event.shiftKey"
            @input="typed"
            @blur="leave"
          />
          <div class="ui-link__text-suffix">
            <LinkOpen v-if="viewOnly && openTarget" v-bind="openTarget" :name="name" />
            <UiButton
              v-if="email && !viewOnly"
              variant="icon"
              class="ui-link__text-clear"
              :disabled="disabled"
              :aria-label="t('field.link.clear')"
              @click="clearAddress($event, () => (email = ''))"
              ><UiIcon name="x" :size="14"
            /></UiButton>
            <LinkSettings
              v-if="!viewOnly"
              v-model:hash="hash"
              v-model:label="label"
              :current-type="currentType"
              :disabled="disabled"
              :active="hasSettings"
              :lang="lang"
            />
          </div>
        </div>
        <div v-else-if="currentType === 'tel'" class="ui-link__text-wrap">
          <UiTextInput
            v-model="tel"
            type="tel"
            autocomplete="tel"
            spellcheck="false"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            v-bind="f"
            @change="leaveAddress($event, typedTel, () => tel)"
            @keydown="tabbed = $event.key === 'Tab' && !$event.shiftKey"
            @input="typed"
            @blur="leave"
          />
          <div class="ui-link__text-suffix">
            <LinkOpen v-if="viewOnly && openTarget" v-bind="openTarget" :name="name" />
            <UiButton
              v-if="tel && !viewOnly"
              variant="icon"
              class="ui-link__text-clear"
              :disabled="disabled"
              :aria-label="t('field.link.clear')"
              @click="clearAddress($event, () => (tel = ''))"
              ><UiIcon name="x" :size="14"
            /></UiButton>
            <LinkSettings
              v-if="!viewOnly"
              v-model:hash="hash"
              v-model:label="label"
              :current-type="currentType"
              :disabled="disabled"
              :active="hasSettings"
              :lang="lang"
            />
          </div>
        </div>
        <LinkInternalPicker
          v-else
          v-model:collection="collection"
          v-model:record-id="recordId"
          :collections="internalCollections"
          :locale="locale"
          :name="name"
          :disabled="disabled"
          :input-id="f.id"
          :invalid="f['aria-invalid'] === 'true'"
          :warning="!!f.class"
          :describedby="f['aria-describedby']"
          :required="f.required"
        >
          <template #suffix>
            <LinkSettings
              v-if="!viewOnly"
              v-model:hash="hash"
              v-model:label="label"
              :current-type="currentType"
              :disabled="disabled"
              :active="hasSettings"
              :lang="lang"
            />
          </template>
        </LinkInternalPicker>
      </div>
      <div v-if="viewOnly && (label || shownAnchor)" class="ui-link__extras" role="group" :aria-label="name">
        <div v-if="label">
          <span :id="textLabelId" class="ui-link__extra-label">{{ t('field.link.text') }}</span>
          <UiTextInput :model-value="label" :lang="lang" readonly :aria-labelledby="textLabelId" />
        </div>
        <div v-if="shownAnchor">
          <span :id="anchorLabelId" class="ui-link__extra-label">{{ t('field.link.anchor') }}</span>
          <UiTextInput :model-value="shownAnchor" readonly :aria-labelledby="anchorLabelId" />
        </div>
      </div>
    </template>
  </UiField>
  <UiLiveStatus :message="announcement" />
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-link__row {
    display: flex;
  }
  .ui-link__extras {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    margin-block-start: var(--k-space-6);
  }
  .ui-link__extra-label {
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
  .ui-link__row > * {
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  .ui-link__text-wrap {
    position: relative;
  }
  .ui-link__text-wrap .ui-input {
    padding-inline-end: 3rem;
  }
  .ui-link__text-suffix {
    position: absolute;
    inset-block: 1px;
    inset-inline-end: 3px;
    display: inline-flex;
    align-items: center;
    gap: 0;
  }
  .ui-link__text-clear {
    @include mixins.control-icon;
  }
}
</style>
