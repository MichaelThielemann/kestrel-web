<script setup lang="ts">
import { computed, ref, useId, useTemplateRef } from 'vue'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import type { FieldComponentProps } from '../../utils/field-component'
import { joinHints } from '../../utils/field-hint'
import { causeAndFix, pluralRule } from '../../utils/validation-text'
import { apiErrorDisplay } from '../../utils/api-failure'
import { fixOf, withFix, type DisplayText } from '../../utils/display-text'
import { useMountTargets } from '../../composables/useMountTargets'
import { useLoadRetry } from '../../composables/useLoadRetry'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<FieldComponentProps>()
const model = defineModel<Record<string, string | null> | null>()

const { t, lang } = useT()
const { locales, primary } = useContentLocales()
const { collections: schemaCollections } = useCollections()
const deps = useActionDeps()
const { schema } = useSchema()
const viewOnly = useViewOnly()

const mounted = computed<string[]>(() => {
  const options: unknown = 'options' in props.field ? props.field.options : undefined
  const listed: unknown =
    typeof options === 'object' && options !== null ? Reflect.get(options, 'collections') : undefined
  return Array.isArray(listed) ? listed.filter((name): name is string => typeof name === 'string') : []
})
const { pages, counts, isGone, listed, denied, failure, load } = useMountTargets(
  deps,
  () => mounted.value,
  () => primary.value,
)

const rows = useTemplateRef<HTMLElement[]>('rows')
const { reloading, recovered, reload } = useLoadRetry(
  load,
  () => failure.value !== null,
  ref({ focusTitle: () => rows.value?.[0]?.querySelector<HTMLElement>('[role="combobox"], input')?.focus() }),
)

const refused = computed(() => denied.value || failure.value?.status === 403)

const withKept = (fix: string): string => (viewOnly.value ? fix : `${fix} ${t('field.mounts.kept')}`)

const problem = computed<DisplayText | null>(() => {
  if (denied.value) return { message: t('field.mounts.noRight'), fix: withKept(t('field.mounts.noRight.fix')) }
  if (failure.value === null) return null
  const shown = apiErrorDisplay(t, failure.value, t('field.mounts.loadFailed'))
  const fix = refused.value ? t('list.forbidden.fix') : (fixOf(shown) ?? t('field.mounts.loadFailed.fix'))
  return withFix(shown, withKept(fix))
})

function unlistedOption(value: string) {
  if (value === '') return { value, label: t('field.mounts.topLevel') }
  if (refused.value) return { value, label: t('field.mounts.notVisible') }
  return { value, label: t(failure.value === null ? 'combobox.loading' : 'combobox.not_loaded') }
}

const optionsOf = (name: string) => {
  if (!listed.value) return [unlistedOption(assigned(name))]
  return [
    { value: '', label: t('field.mounts.topLevel') },
    ...pages.value.map((page) => ({ value: page.id, label: page.path ? `${page.label} (${page.path})` : page.label })),
    ...(isGone(assigned(name)) ? [{ value: assigned(name), label: t('field.mounts.gone') }] : []),
  ]
}

function labelOf(name: string): string {
  const def = schemaCollections.value.find((entry) => entry.name === name)
  return resolveLocalized(def?.label?.plural, lang.value) ?? name
}

function assigned(name: string): string {
  return model.value?.[name] ?? ''
}

const LIMIT_NEAR = 0.8

function resultingPath(name: string): string {
  const page = pages.value.find((entry) => entry.id === assigned(name))
  const base = page?.path ?? ''
  return `${base === '/' ? '' : base}/${t('field.mounts.pathExample')}`
}

function assignedLabel(name: string): string {
  return optionsOf(name).find((option) => option.value === assigned(name))?.label ?? ''
}

function assign(name: string, value: string | null) {
  model.value = { ...(model.value ?? {}), [name]: value === '' || value === null ? null : value }
}

function moved(name: string): number | undefined {
  const count = counts.value[name]
  return count === undefined ? undefined : count * Math.max(locales.value.length, 1)
}

function moves(name: string): string {
  const n = moved(name)
  if (n === undefined) return t('field.mounts.movesAll')
  return t(`field.mounts.moves_${pluralRule(lang.value, n)}`, { n })
}

function warningOf(name: string): string | null {
  if (isGone(assigned(name))) return causeAndFix(t, t('field.mounts.goneWarning'), t('field.mounts.goneWarning.fix'))
  if (viewOnly.value || !listed.value) return null
  const n = moved(name)
  const limit = schema.value?.maxCascade
  if (n === undefined || limit === undefined || n < limit * LIMIT_NEAR) return null
  return t(`field.mounts.limit_${pluralRule(lang.value, limit)}`, { limit })
}

const uid = useId()
const intro = computed(() => (viewOnly.value ? props.hint : joinHints(props.hint, t('field.mounts.hint'))))
const introId = `${uid}-intro`
const problemId = `${uid}-problem`
const pathId = (name: string) => `${uid}-path-${name}`
const describedBy = (name: string, ...own: (string | undefined)[]) =>
  [intro.value ? introId : undefined, listed.value ? pathId(name) : undefined, ...own, problem.value && problemId]
    .filter(Boolean)
    .join(' ')
</script>

<template>
  <KestrelUiFieldset v-slot="whole" :label="t('field.mounts.label')" :error="error" class="field-mounts">
    <p v-if="intro" :id="introId" class="field-mounts__intro">{{ intro }}</p>
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiAlert v-if="problem" :id="problemId" variant="warning">
      <KestrelUiMessageLines :text="problem" />
      <template v-if="!refused" #actions>
        <KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          icon="rotate-cw"
          :loading="reloading"
          @click="reload"
          >{{ t('common.retry') }}</KestrelUiButton
        >
      </template>
    </KestrelUiAlert>
    <KestrelUiLoadingText v-else-if="!listed">{{ withKept(t('combobox.loading')) }}</KestrelUiLoadingText>
    <div v-for="collection in mounted" :key="collection" ref="rows" class="field-mounts__row">
      <KestrelUiField
        :id="`${id ?? 'mounts'}-${collection}`"
        :label="labelOf(collection)"
        :hint="viewOnly || !listed || isGone(assigned(collection)) ? undefined : moves(collection)"
        hint-visible
        :warning="warningOf(collection)"
      >
        <template #default="f">
          <KestrelUiTextInput
            v-if="viewOnly"
            :model-value="assignedLabel(collection)"
            readonly
            v-bind="f"
            :aria-describedby="describedBy(collection, f['aria-describedby'])"
          />
          <KestrelUiSelect
            v-else
            :model-value="assigned(collection)"
            :options="optionsOf(collection)"
            :disabled="disabled || !listed"
            v-bind="f"
            :aria-invalid="whole['aria-invalid']"
            :aria-describedby="describedBy(collection, f['aria-describedby'], whole['aria-describedby'])"
            @update:model-value="(v) => assign(collection, v ?? null)"
          />
          <p v-if="listed" :id="pathId(collection)" class="field-mounts__path">
            {{
              isGone(assigned(collection))
                ? t('field.mounts.noPath')
                : t('field.mounts.path', { path: resultingPath(collection) })
            }}
          </p>
        </template>
      </KestrelUiField>
    </div>
  </KestrelUiFieldset>
</template>

<style lang="scss" scoped>
.field-mounts > :deep(.ui-fieldset__legend) {
  color: var(--k-text);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-semibold);
}
.field-mounts__intro {
  margin-block-end: var(--k-space-8);
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.field-mounts__path {
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.field-mounts__row {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-4);
}
</style>
