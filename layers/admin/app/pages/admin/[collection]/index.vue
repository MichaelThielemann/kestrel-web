<script setup lang="ts">
import { humanizeFieldName } from '../../../utils/humanize'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useOpenedDirectly } from '#kestrel-admin/composables/useOpenedDirectly'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({
  layout: 'admin',
  middleware: 'admin-auth',
  key: (route) =>
    `${String(route.params.collection)}::${typeof route.query.locale === 'string' ? route.query.locale : ''}`,
})

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

const route = useRoute()
const collection = firstParam(route.params.collection)
const localeParam = computed(() =>
  typeof route.query.locale === 'string' ? route.query.locale.trim() || undefined : undefined,
)
const { primary } = useContentLocales()

const { t, lang } = useT()
const openedDirectly = useOpenedDirectly()
const { collections } = useCollections()
const capabilities = useCapabilities()
const def = computed(() => collections.value.find((c) => c.name === collection) ?? null)
const hasCapability = computed(
  () => def.value !== null && capabilities.hasVerb(collection, def.value.mode === 'single' ? 'get' : 'listAll'),
)

const showTrash = computed(
  () => def.value?.mode === 'multi' && route.query.trash === '1' && capabilities.hasVerb(collection, 'trash'),
)
const listLocale = computed(() => (def.value?.translatable ? localeParam.value || primary.value : undefined))
const pluralTitle = computed(
  () => resolveLocalized(def.value?.label?.plural, lang.value) ?? humanizeFieldName(collection),
)
const singletonTitle = computed(
  () => resolveLocalized(def.value?.label?.singular, lang.value) ?? humanizeFieldName(collection),
)

if (def.value?.mode === 'single' && def.value.placement === 'system') {
  await navigateTo({ path: '/admin/system', query: { ...route.query, tab: collection } }, { replace: true })
}
</script>

<template>
  <section class="collection">
    <template v-if="!def">
      <KestrelAdminBar :title="collection" />
      <KestrelBlockedView
        class="collection__missing"
        icon="search"
        :title="t('collection.unknown', { name: collection })"
      />
    </template>
    <template v-else-if="!hasCapability">
      <KestrelAdminBar :title="pluralTitle" />
      <KestrelBlockedView :title="t('capability.unavailable')" />
    </template>

    <KestrelCollectionTrash
      v-else-if="showTrash"
      :collection="collection"
      :plural="pluralTitle"
      :locale="listLocale"
      :schema="def"
    />

    <Suspense v-else-if="def.mode === 'multi' || def.placement !== 'system'" :suspensible="!openedDirectly">
      <KestrelCollectionList v-if="def.mode === 'multi'" :schema="def" :locale="listLocale" :title="pluralTitle" />
      <KestrelSingletonEditor
        v-else
        :collection="collection"
        :title="singletonTitle"
        :locale-param="def.translatable ? localeParam : undefined"
      />
      <template #fallback>
        <div class="list">
          <KestrelAdminBar :title="def.mode === 'multi' ? pluralTitle : singletonTitle" />
          <div class="collection__waiting">
            <KestrelUiLoadingText class="collection__loading">{{ t('common.loading') }}</KestrelUiLoadingText>
          </div>
        </div>
      </template>
    </Suspense>
  </section>
</template>

<style lang="scss">
@use '../../../assets/scss/mixins';
@use '../../../assets/scss/scope' as *;

#{$root} {
  .collection {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;

    &:has(> .admin-bar, > .list, > .collection-trash, > .singleton) {
      @include mixins.page-frame;
    }

    &:not(:has(> .admin-bar, > .list, > .collection-trash, > .singleton)) {
      @include mixins.focus-room;
    }

    &__waiting {
      @include mixins.list-body;
    }

    &__loading {
      padding: var(--k-space-12);
    }
  }
}
</style>
