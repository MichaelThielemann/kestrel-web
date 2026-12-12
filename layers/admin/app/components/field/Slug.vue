<script setup lang="ts">
import { computed } from 'vue'
import { slugify } from '#kestrel-admin/utils/kestrel'
import { fieldIs } from '#kestrel-admin/types/kestrel'
import { RESERVED_PAGE_SEGMENTS } from '#kestrel-core/mount-path'
import type { FieldComponentProps } from '../../utils/field-component'
import { joinHints } from '../../utils/field-hint'
import { editorFormContextKey } from '../../utils/editor-form-context'
import { PARENT_FIELD, pathPreviewKey } from '../../composables/usePathPreview'
import { isParentCode, parentReasonText, pathReasonText } from '../../utils/path-reasons'
import { resolveLocalized } from '../../utils/localized'
import { humanizeFieldName } from '../../utils/humanize'
import { contentLang } from '../../utils/field-lang'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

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
  return Boolean(form.following[props.fieldKey ?? props.name]) && slugify(String(form.values[from] ?? '')) === model.value
})

const opts = computed(() => {
  const field = props.field
  return fieldIs(field, 'slug') ? field.options : undefined
})
const fromField = computed(() => opts.value?.from)

const paths = inject(pathPreviewKey, null)
const preview = computed(() => paths?.preview.value ?? null)
const notesId = useId()

const localePrefix = computed(() => (props.locale === primary.value && !prefixPrimary.value ? '/' : `/${props.locale}/`))
const prefix = computed(() => {
  const path = preview.value?.path ?? ''
  const slug = model.value ?? ''
  return slug !== '' && path.endsWith(`/${slug}`) ? path.slice(0, path.length - slug.length) : localePrefix.value
})

const viewOnly = useViewOnly()
const rootPlaceholder = computed(() => (model.value ? undefined : t('field.slug.rootPlaceholder')))
const followedLabel = computed(() => {
  const from = fromField.value
  if (!from) return ''
  return resolveLocalized(form?.fields.value[from]?.label, lang.value) ?? humanizeFieldName(from)
})
const builtinHint = computed(() => {
  if (!model.value) return t('pageSettings.slugHomeHint')
  return auto.value ? t('field.slug.following', { field: followedLabel.value }) : undefined
})

const topLevel = computed(() => {
  const parent = form?.values.parent
  return typeof parent !== 'string' || parent === ''
})
const reserved = computed(() => topLevel.value && typeof model.value === 'string' && (RESERVED_PAGE_SEGMENTS as readonly string[]).includes(model.value))
const localeCode = computed(() => topLevel.value && typeof model.value === 'string' && locales.value.includes(model.value))
const taken = computed(() => {
  const conflict = preview.value?.conflict
  if (!conflict) return undefined
  const locale = conflict.locale.toUpperCase()
  return capabilities.hasVerb(conflict.type, 'readAny') ? t('field.slug.taken', { path: conflict.path, locale, label: conflict.label }) : t('editor.pathTaken', { path: conflict.path, locale })
})
const displayError = computed(() => {
  if (reserved.value) return t('field.slug.reserved', { slug: model.value ?? '' })
  if (localeCode.value) return t('field.slug.locale', { slug: model.value ?? '' })
  return props.error ?? taken.value
})

const notes = computed(() => {
  const current = preview.value
  if (!current) return []
  const out = current.shadows.map((shadow) => t('field.slug.shadows', { path: shadow.path, label: shadow.label }))
  if (current.exposesParentSlug) out.push(t('field.slug.exposesParent', { label: current.exposesParentSlug.label }))
  const unreachable = paths?.unreachable.value
  const parentShown = form?.errors[PARENT_FIELD]
  const parentHasError = parentShown !== undefined && isParentCode(current.reasonDetail?.code) && (parentShown === parentReasonText(t, 'parentWithoutSlug') || parentShown === parentReasonText(t, 'parentMissing'))
  if (unreachable && !displayError.value && !parentHasError) out.push(t('field.slug.unreachable', { reason: pathReasonText(t, current) }))
  return out
})

function describedBy(base: string | undefined): string | undefined {
  return [base, notes.value.length > 0 ? notesId : undefined].filter(Boolean).join(' ') || undefined
}

function onBlur() {
  if (viewOnly.value) return
  const cur = model.value ?? ''
  if (!cur.trim()) return
  const s = slugify(cur)
  if (s && s !== cur) model.value = s
}

function onFocus(event: FocusEvent) {
  if (auto.value && event.target instanceof HTMLInputElement) event.target.select()
}
</script>

<template>
  <KestrelUiField :id="id" :label="name" :hint="joinHints(hint, builtinHint)" :error="displayError">
    <template #default="f">
      <div class="field-slug">
        <span class="field-slug__prefix">{{ prefix }}</span>
        <KestrelUiTextInput
          :id="f.id"
          v-model="model"
          class="field-slug__input"
          :class="{ 'field-slug__input--auto': auto }"
          type="text"
          :placeholder="rootPlaceholder"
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
        <li v-for="note in notes" :key="note">{{ note }}</li>
      </ul>
    </template>
  </KestrelUiField>
</template>

<style lang="scss" scoped>
.field-slug {
  display: flex; align-items: stretch; min-width: 0;
  border: 1px solid var(--color-control-border, var(--color-border)); border-radius: var(--radius-md);
  background: var(--color-surface); overflow: hidden;
}
.field-slug__prefix {
  display: inline-flex; align-items: center; padding: var(--space-2) var(--space-4);
  background: var(--color-surface-2); color: var(--color-text-muted);
  border-right: 1px solid var(--color-border); font-size: var(--text-sm); white-space: nowrap;
}
.field-slug :deep(.ui-input-wrap) { flex: 1 1 auto; min-width: 0; width: auto; }
.field-slug :deep(.field-slug__input) {
  width: 100%; padding: var(--space-2) var(--space-4);
  border: 0; border-radius: 0; background: transparent; color: var(--color-text); font: inherit; font-size: var(--text-base);
  &:focus, &:focus-visible { outline: none; }
  &.field-slug__input--auto { color: var(--color-text-muted); }
}
.field-slug:focus-within { border-color: var(--color-primary); }
.field-slug:has(:focus-visible) { outline: 2px solid var(--color-focus); outline-offset: -2px; }
.field-slug__notes {
  margin: 0; padding: 0; list-style: none;
  display: flex; flex-direction: column; gap: var(--space-1);
  font-size: var(--text-sm); color: var(--color-warning-text);
}
</style>
