<script setup lang="ts">
import { titleText } from '#kestrel-core/app/utils/title-text'
import { computed, ref, watch } from 'vue'
import { SLUG_MAX_LENGTH } from '@michaelthielemann/kestrel-contracts/helpers/content-schema'
import { addressOf, slugify, validateField } from '#kestrel-admin/utils/kestrel'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { RESERVED_PAGE_SEGMENTS } from '#kestrel-core/mount-path'
import type { FieldComponentProps } from '../../utils/field-component'
import { joinHints } from '../../utils/field-hint'
import { validationText } from '../../utils/validation-text'
import { isBlankAddress, startPageAt } from '../../utils/edit-form'
import { takenAddress } from '../../utils/taken-address'
import { editorFormContextKey, fieldScopeKey } from '../../utils/editor-form-context'
import { PARENT_FIELD, pathPreviewKey } from '../../composables/usePathPreview'
import { isParentCode, pathReasonText } from '../../utils/path-reasons'
import { resolveLocalized } from '../../utils/localized'
import { humanizeFieldName } from '../../utils/humanize'
import RedirectNote from '../RedirectNote.vue'
import { contentLang } from '../../utils/field-lang'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { textOf } from '#kestrel-core/text-of'

const props = defineProps<FieldComponentProps>()
const model = defineModel<string | null>()

const { t, lang } = useT()
const { locales, primary, prefixPrimary } = useContentLocales()
const form = inject(editorFormContextKey, null)
const capabilities = useCapabilities()
const inputLang = computed(() => contentLang(props.field, props.locale))

const auto = computed(() => {
  const from = fromField.value
  if (!from || !form || !model.value) return false
  return (
    Boolean(form.following[props.fieldKey ?? props.name]) && addressOf(textOf(form.values[from] ?? '')) === model.value
  )
})

const opts = computed(() => {
  const field = props.field
  return fieldIs(field, 'slug') ? field.options : undefined
})
const fromField = computed(() => opts.value?.from)

const paths = inject(pathPreviewKey, null)
const preview = computed(() => paths?.preview.value ?? null)
const notesId = useId()
const redirectNoteId = useId()
const covering = computed(() => paths?.covering.value ?? null)
const redirectNote = computed(() =>
  covering.value && preview.value
    ? t('field.slug.redirected', { path: preview.value.path, from: covering.value.from, to: covering.value.to })
    : undefined,
)

const localePrefix = computed(() =>
  props.locale === primary.value && !prefixPrimary.value ? '/' : `/${props.locale}/`,
)
const prefix = computed(() => {
  const path = preview.value?.path ?? ''
  const slug = model.value ?? ''
  return slug !== '' && path.endsWith(`/${slug}`) ? path.slice(0, path.length - slug.length) : localePrefix.value
})

const viewOnly = useViewOnly()
const topLevel = computed(() => {
  const parent = form?.values.parent
  return typeof parent !== 'string' || parent === ''
})
const entryField = inject(fieldScopeKey, null) === null
const namesStartPage = computed(
  () => entryField && startPageAt(form?.startPage?.value, form?.values ?? {})?.field === (props.fieldKey ?? props.name),
)
const emptyForStartPage = computed(() => namesStartPage.value && !model.value?.trim())
const rootPlaceholder = computed(() => (emptyForStartPage.value ? t('field.slug.rootPlaceholder') : undefined))

const spacesRemoved = ref(false)
watch(
  model,
  (value) => {
    if (value) spacesRemoved.value = isBlankAddress(value)
  },
  { immediate: true },
)
watch(
  () => props.locale,
  () => {
    spacesRemoved.value = false
  },
)
const spacesNote = computed(() => (spacesRemoved.value && !viewOnly.value ? t('field.slug.spacesRemoved') : undefined))
const followedLabel = computed(() => {
  const from = fromField.value
  if (!from) return ''
  return resolveLocalized(form?.fields.value[from]?.label, lang.value) ?? humanizeFieldName(from)
})
const builtinHint = computed(() => {
  if (emptyForStartPage.value) return t('pageSettings.slugHomeHint')
  return auto.value ? t('field.slug.following', { field: followedLabel.value }) : undefined
})

const reserved = computed(
  () =>
    topLevel.value &&
    typeof model.value === 'string' &&
    (RESERVED_PAGE_SEGMENTS as readonly string[]).includes(model.value),
)
const localeCode = computed(
  () => topLevel.value && typeof model.value === 'string' && locales.value.includes(model.value),
)
function statementOf(startPage: boolean) {
  const conflict = preview.value?.conflict
  if (!conflict || emptyForStartPage.value !== startPage) return undefined
  const holder = capabilities.hasVerb(conflict.type, 'readAny') ? titleText(conflict.label) : undefined
  return takenAddress(t, { startPage, path: conflict.path, locale: conflict.locale, holder })
}
const taken = computed(() => statementOf(false))
const bounded = computed(() => entryField && !viewOnly.value)
const counter = computed(() => (!bounded.value ? undefined : `${(model.value ?? '').length} / ${SLUG_MAX_LENGTH}`))
const tooLong = computed(() => {
  const problem = bounded.value ? validateField({ type: 'slug' }, model.value, { entryField }) : null
  return problem ? validationText(t, lang.value, problem) : undefined
})
const unchanged = computed(
  () =>
    !!model.value && form?.writtenKeys !== undefined && !form.writtenKeys.value.includes(props.fieldKey ?? props.name),
)
const refused = computed(() => {
  const slug = model.value ?? ''
  if (reserved.value) return { text: t('field.slug.reserved', { slug }), fix: t('field.slug.reserved.fix') }
  if (localeCode.value) return { text: t('field.slug.locale', { slug }), fix: t('field.slug.locale.fix') }
  return undefined
})
const homeTaken = computed(() => (viewOnly.value || form?.pristine?.value ? undefined : statementOf(true)))
const displayError = computed(() => {
  if (tooLong.value && !unchanged.value) return tooLong.value
  if (refused.value) return refused.value.text
  if (homeTaken.value) return homeTaken.value.message
  return (props.error === tooLong.value ? undefined : props.error) ?? taken.value?.message
})
const storedTooLong = computed(() =>
  unchanged.value && tooLong.value
    ? {
        message: t('validation.addressTooLong.stored', { max: SLUG_MAX_LENGTH }),
        fix: t('validation.addressTooLong.fix'),
      }
    : undefined,
)
const shownError = computed(() => {
  const message = displayError.value
  if (!message || viewOnly.value) return message
  if (message === tooLong.value) return { message, fix: t('validation.addressTooLong.fix') }
  const statement = [homeTaken.value, taken.value].find((each) => each?.message === message)
  if (statement) return statement
  return message === refused.value?.text ? { message, fix: refused.value.fix } : message
})

const notes = computed(() => {
  const current = preview.value
  if (!current) return []
  const out = current.shadows.map((shadow) =>
    t('field.slug.shadows', { path: shadow.path, label: titleText(shadow.label) }),
  )
  if (current.exposesParentSlug)
    out.push(t('field.slug.exposesParent', { label: titleText(current.exposesParentSlug.label) }))
  const unreachable = paths?.unreachable.value
  const parentHasError = isParentCode(form?.errorReasons[PARENT_FIELD]) && isParentCode(current.reasonDetail?.code)
  if (unreachable && !displayError.value && !parentHasError)
    out.push(t('field.slug.unreachable', { reason: pathReasonText(t, current) }))
  return out
})

function describedBy(base: string | undefined): string | undefined {
  return (
    [base, notes.value.length > 0 ? notesId : undefined, redirectNote.value ? redirectNoteId : undefined]
      .filter(Boolean)
      .join(' ') || undefined
  )
}

function onBlur() {
  if (viewOnly.value) return
  const cur = model.value ?? ''
  if (isBlankAddress(cur)) {
    model.value = ''
    return
  }
  if (!cur) return
  const s = slugify(cur)
  if (s && s !== cur) model.value = s
}

function onFocus(event: FocusEvent) {
  if (auto.value && event.target instanceof HTMLInputElement) event.target.select()
}
</script>

<template>
  <KestrelUiField
    :id="id"
    :label="name"
    :required="field.required"
    :hint="joinHints(hint, builtinHint)"
    :error="shownError"
    :warning="storedTooLong ?? gap"
    :note="spacesNote"
    :counter="counter"
    :counter-warning="!!tooLong"
  >
    <template #default="f">
      <div class="field-slug">
        <KestrelUiClipped class="field-slug__prefix" :text="prefix"
          ><span dir="ltr">{{ prefix }}</span></KestrelUiClipped
        >
        <KestrelUiTextInput
          :id="f.id"
          v-model="model"
          class="field-slug__input"
          :class="[f.class, { 'field-slug__input--auto': auto }]"
          type="text"
          :placeholder="rootPlaceholder"
          :required="f.required"
          :aria-invalid="f['aria-invalid']"
          :aria-describedby="describedBy(f['aria-describedby'])"
          :lang="inputLang"
          :disabled="disabled && !viewOnly"
          :readonly="viewOnly"
          @focus="onFocus"
          @blur="onBlur"
        />
      </div>
      <ul v-if="notes.length" :id="notesId" class="field-slug__notes">
        <li v-for="note in notes" :key="note">
          <KestrelUiNoteLine as="span" tone="warning" size="sm" toned>{{ note }}</KestrelUiNoteLine>
        </li>
      </ul>
      <RedirectNote v-if="redirectNote" :id="redirectNoteId" :text="redirectNote" link />
    </template>
  </KestrelUiField>
</template>

<style lang="scss" scoped>
@use '../../assets/scss/mixins';

.field-slug {
  position: relative;
  display: flex;
  align-items: stretch;
  min-width: 0;
  border: 1px solid var(--k-border-strong);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  overflow: hidden;
}
.field-slug :deep(.field-slug__prefix) {
  display: block;
  align-content: center;
  flex: 0 1 auto;
  max-inline-size: 60%;
  direction: rtl;
  padding: var(--k-space-4) var(--k-space-8);
  background: var(--k-bg-subtle);
  color: var(--k-text-secondary);
  border-right: 1px solid var(--k-border);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  white-space: nowrap;
}
.field-slug :deep(.ui-input-wrap) {
  flex: 1 1 6rem;
  min-width: 0;
  width: auto;
}
.field-slug :deep(.field-slug__input) {
  width: 100%;
  min-block-size: calc(var(--k-h-control) - 2 * var(--k-line));
  padding: var(--k-space-4) var(--k-space-8);
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--k-text);
  font: inherit;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  &:focus,
  &:focus-visible {
    outline: none;
  }
  &.field-slug__input--auto {
    color: var(--k-text-secondary);
  }
}
.field-slug::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
}
.field-slug :deep(.field-slug__input:is([aria-invalid='true'], .is-warning)) {
  box-shadow: none;
}
.field-slug:focus-within {
  border-color: var(--k-accent);
}
.field-slug:has(.field-slug__input[aria-invalid='true']) {
  &,
  &::after {
    @include mixins.invalid-frame;
  }
}
.field-slug:has(.field-slug__input.is-warning) {
  &,
  &::after {
    @include mixins.warning-frame;
  }
}
.field-slug:has(:focus-visible) {
  outline: var(--k-focus-width) solid var(--k-focus-ring);
  outline-offset: calc(-1 * var(--k-focus-width));
}
.field-slug:has(.field-slug__input[readonly]) {
  border-color: var(--k-border);
  background: var(--k-bg-subtle);
}
.field-slug:has(.field-slug__input[readonly]) :deep(.field-slug__prefix) {
  background: transparent;
}
.field-slug :deep(.field-slug__input[readonly]) {
  text-overflow: ellipsis;
}
.field-slug:has(.field-slug__input:disabled) {
  border-color: var(--k-disabled-border);
  background: var(--k-disabled-bg);
  cursor: not-allowed;
}
.field-slug:has(.field-slug__input:disabled) :deep(.field-slug__prefix) {
  background: transparent;
  color: var(--k-disabled-text);
  border-right-color: var(--k-disabled-border);
}
.field-slug :deep(.field-slug__input:disabled) {
  color: var(--k-disabled-text);
  cursor: not-allowed;
}
.field-slug__notes {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
}
</style>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .ui-field-row:has(.field-slug__notes) {
  grid-template-columns: 1fr;
}
</style>
