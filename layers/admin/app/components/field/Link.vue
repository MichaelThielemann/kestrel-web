<script setup lang="ts">
import { computed, useId } from 'vue'
import UiField from '../ui/Field.vue'
import UiButton from '../ui/Button.vue'
import UiButtonGroup from '../ui/ButtonGroup.vue'
import UiTextInput from '../ui/TextInput.vue'
import UiIcon from '../ui/Icon.vue'
import LinkInternalPicker from './LinkInternalPicker.vue'
import LinkSettings from './LinkSettings.vue'
import LinkOpen from './LinkOpen.vue'
import { hasExtras, useLinkField } from '../../composables/useLinkField'
import type { IconName } from '../../utils/icons'
import type { FieldComponentProps } from '../../utils/field-component'
import { contentLang } from '../../utils/field-lang'
import type { DisplayText } from '../../utils/display-text'
import { validationParts } from '../../utils/validation-text'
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
const shownError = computed<DisplayText | undefined>(() => {
  if (!props.error) return undefined
  const { cause, fix } = validationParts(t, props.error)
  return fix === undefined ? cause : { message: cause, fix }
})
const lang = computed(() => contentLang(props.field, props.locale))
const allowed = computed<LinkType[]>(() => {
  const field = props.field
  return fieldIs(field, 'link') ? (field.options?.types ?? ALL) : ALL
})
const internalCollections = computed(() => {
  const field = props.field
  return fieldIs(field, 'link') ? field.options?.collections : undefined
})

const { currentType, typeModel, url, email, tel, label, collection, recordId, hash } = useLinkField(model, allowed)

const openTarget = computed<{ href: string; icon: IconName; newTab?: boolean } | null>(() => {
  if (currentType.value === 'external' && /^(https?:\/\/|\/(?![/\\]))/i.test(url.value)) return { href: url.value, icon: 'external-link', newTab: true }
  if (currentType.value === 'email' && email.value) return { href: `mailto:${encodeURI(email.value)}`, icon: 'message-square' }
  if (currentType.value === 'tel' && tel.value) return { href: `tel:${encodeURI(tel.value)}`, icon: 'smartphone' }
  return null
})

const textLabelId = useId()
const anchorLabelId = useId()
const shownAnchor = computed(() => (currentType.value === 'tel' || currentType.value === 'email' ? '' : hash.value))

const hasSettings = computed(() => hasExtras(model.value))
const typeOptions = computed(() => SEGMENT_ORDER.filter((ltype) => allowed.value.includes(ltype)).map((ltype) => ({ value: ltype, label: t(TYPE_KEYS[ltype]) })))
</script>

<template>
  <UiField :id="id" :label="name" :hint="hint" :error="shownError" :warning="gap" :required="required">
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
            type="url"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            :placeholder="t('field.link.url_placeholder')"
            v-bind="f"
          />
          <div class="ui-link__text-suffix">
            <LinkOpen v-if="viewOnly && openTarget" v-bind="openTarget" :name="name" />
            <UiButton
              v-if="url && !viewOnly"
              variant="icon"
              class="ui-link__text-clear"
              :disabled="disabled"
              :aria-label="t('field.link.clear')"
              @click="url = ''"
            ><UiIcon name="x" :size="14" /></UiButton>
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
            type="email"
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            v-bind="f"
          />
          <div class="ui-link__text-suffix">
            <LinkOpen v-if="viewOnly && openTarget" v-bind="openTarget" :name="name" />
            <UiButton
              v-if="email && !viewOnly"
              variant="icon"
              class="ui-link__text-clear"
              :disabled="disabled"
              :aria-label="t('field.link.clear')"
              @click="email = ''"
            ><UiIcon name="x" :size="14" /></UiButton>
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
            :disabled="disabled && !viewOnly"
            :readonly="viewOnly"
            v-bind="f"
          />
          <div class="ui-link__text-suffix">
            <LinkOpen v-if="viewOnly && openTarget" v-bind="openTarget" :name="name" />
            <UiButton
              v-if="tel && !viewOnly"
              variant="icon"
              class="ui-link__text-clear"
              :disabled="disabled"
              :aria-label="t('field.link.clear')"
              @click="tel = ''"
            ><UiIcon name="x" :size="14" /></UiButton>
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
