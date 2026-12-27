<script setup lang="ts">
import { computed, toRef } from 'vue'
import { localePath } from '#kestrel-admin/utils/kestrel'
import { titleText } from '#kestrel-core/app/utils/title-text'
import type { PageSeo } from '#kestrel-admin/types/api'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSiteDescription } from '#kestrel-admin/composables/useSiteDescription'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'

const props = defineProps<{
  value: PageSeo
  pageTitle?: string

  slug?: string
  path?: string
  unaddressed?: boolean
  locale: string
  localized?: boolean
  disabled?: boolean
  source?: { locale: string; seo: PageSeo | null | undefined }
}>()
const emit = defineEmits<{ update: [seo: PageSeo] }>()
const { t } = useT()
const viewOnly = useViewOnly()
const { schema } = useSchema()
const searched = computed(() => schema.value?.search === true)
const noindexLabel = computed(() => t(searched.value ? 'seo.noindexLabelSearch' : 'seo.noindexLabel'))
const { primary, prefixPrimary } = useContentLocales()

const TITLE_MAX = 60
const DESC_MAX = 160

function patch(next: Partial<PageSeo>) {
  emit('update', { ...props.value, ...next })
}

const { text: siteDescription, status: siteStatus } = useSiteDescription(toRef(props, 'locale'))

const pageTitleText = computed(() => titleText(props.pageTitle))
const ownTitle = computed(() => props.value.title?.trim() || pageTitleText.value.trim())
const previewTitle = computed(() => ownTitle.value || t('common.untitled'))
const ownDescription = computed(() => props.value.description?.trim() ?? '')
const noDescription = computed(() => !ownDescription.value && !siteDescription.value && siteStatus.value === 'ready')
const previewDesc = computed(() => {
  if (ownDescription.value || siteDescription.value) return ownDescription.value || siteDescription.value
  return noDescription.value ? t('seo.noDescription') : ''
})
const previewPending = computed(() => !ownDescription.value && siteStatus.value === 'loading')
const previewFailed = computed(() => !ownDescription.value && siteStatus.value === 'failed')
const descPlaceholder = computed(() => siteDescription.value || undefined)

const siteUrl = computed(() => String(useRuntimeConfig().public.siteUrl ?? '').replace(/(?<!\/)\/+$/, ''))
const previewUrl = computed(() => {
  if (props.unaddressed) return ''
  const slug = props.slug?.trim() ?? ''
  const path = props.path || localePath(slug ? `/${slug}` : '/', props.locale, primary.value, prefixPrimary.value)
  return `${siteUrl.value || (import.meta.client ? window.location.host : '')}${path}`
})

const sourceTitle = computed(() => (props.source?.seo?.title ?? '').trim())
const sourceDescription = computed(() => (props.source?.seo?.description ?? '').trim())

const textLang = computed(() => (props.localized ? props.locale : undefined))
const titleLen = computed(() => (props.value.title ?? '').length)
const descLen = computed(() => (props.value.description ?? '').length)
</script>

<template>
  <div class="seo-fields">
    <KestrelSectionLabel
      class="seo-fields__section-label"
      :label="t('seo.sectionLabel')"
      :hint="t(searched ? 'seo.sectionHintSearch' : 'seo.sectionHint')"
    />

    <div class="seo-preview" :aria-busy="previewPending">
      <div v-if="previewUrl" class="seo-preview__url" aria-hidden="true">{{ previewUrl }}</div>
      <div class="seo-preview__title" :class="{ 'seo-preview__title--untitled': !ownTitle }" aria-hidden="true">
        {{ previewTitle }}
      </div>
      <p v-if="previewFailed" class="seo-preview__note" role="status">{{ t('seo.siteDescriptionFailed') }}</p>
      <div
        v-else
        class="seo-preview__desc"
        :class="{ 'seo-preview__desc--pending': previewPending, 'seo-preview__desc--none': noDescription }"
        aria-hidden="true"
      >
        {{ previewDesc }}
      </div>
    </div>

    <KestrelUiField
      class="seo-fields__title"
      :label="t('seo.metaTitle')"
      :cleanable="{ value: value.title, disabled, write: (title: string) => patch({ title }) }"
      :counter="viewOnly ? undefined : `${titleLen} / ${TITLE_MAX}`"
    >
      <template #default="f">
        <KestrelUiTextInput
          :model-value="value.title ?? ''"
          :placeholder="pageTitleText"
          :lang="textLang"
          :disabled="disabled && !viewOnly"
          :readonly="viewOnly"
          v-bind="f"
          @update:model-value="(v) => patch({ title: v ?? '' })"
        />
      </template>
    </KestrelUiField>
    <KestrelFieldSource
      v-if="source"
      :name="t('seo.metaTitle')"
      :locale="source.locale"
      :text="sourceTitle"
      :empty="sourceTitle === ''"
      :same="(value.title ?? '').trim() === sourceTitle"
      :can-copy="!viewOnly"
      :locked="disabled"
      @copy="patch({ title: sourceTitle })"
    />

    <KestrelUiField
      class="seo-fields__desc"
      :label="t('seo.metaDescription')"
      :cleanable="{
        value: value.description,
        multiline: true,
        disabled,
        write: (description: string) => patch({ description }),
      }"
      :counter="viewOnly ? undefined : `${descLen} / ${DESC_MAX}`"
    >
      <template #default="f">
        <KestrelUiTextarea
          :model-value="value.description ?? ''"
          :placeholder="descPlaceholder"
          :rows="3"
          :lang="textLang"
          :disabled="disabled && !viewOnly"
          :readonly="viewOnly"
          v-bind="f"
          @update:model-value="(v) => patch({ description: v ?? '' })"
        />
      </template>
    </KestrelUiField>
    <KestrelFieldSource
      v-if="source"
      :name="t('seo.metaDescription')"
      :locale="source.locale"
      :text="sourceDescription"
      :empty="sourceDescription === ''"
      :same="(value.description ?? '').trim() === sourceDescription"
      :can-copy="!viewOnly"
      :locked="disabled"
      @copy="patch({ description: sourceDescription })"
    />

    <KestrelUiField v-if="viewOnly" :label="noindexLabel">
      <template #default="f">
        <KestrelUiTextInput
          :model-value="value.noindex ? t('field.boolean.yes') : t('field.boolean.no')"
          readonly
          v-bind="f"
        />
      </template>
    </KestrelUiField>
    <label v-else class="seo-fields__noindex">
      <KestrelUiCheckbox
        :model-value="!!value.noindex"
        :disabled="disabled"
        @update:model-value="(v) => patch({ noindex: v })"
      />
      <span>{{ noindexLabel }}</span>
    </label>

    <slot />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .seo-fields {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);

    &__section-label {
      justify-content: flex-start;
      padding-top: var(--k-space-6);
      border-top: 1px solid var(--k-border);
      font-weight: var(--k-weight-semibold);
    }

    &__noindex {
      @include mixins.first-line-row(auto minmax(0, 1fr), span);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__noindex:is(label) {
      cursor: pointer;
    }
  }

  .seo-preview {
    padding: var(--k-space-8);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);

    &__url {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: var(--k-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    &__title {
      margin-top: var(--k-space-4);
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      color: var(--k-accent);
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 1;
      line-clamp: 1;
      -webkit-box-orient: vertical;

      &--untitled {
        color: var(--k-text-muted);
      }
    }
    &__note {
      margin: var(--k-space-4) 0 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
    &__desc--pending {
      min-height: 2lh;
    }
    &__desc {
      margin-top: var(--k-space-4);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text);
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      -webkit-box-orient: vertical;

      &--none {
        color: var(--k-text-muted);
        display: block;
      }
    }
  }
}
</style>
