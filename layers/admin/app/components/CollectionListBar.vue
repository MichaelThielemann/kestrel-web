<script setup lang="ts">
import { computed } from 'vue'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useKeptFocus } from '#kestrel-admin/composables/useKeptFocus'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{
  collection: string
  locale?: string
  hasTree: boolean
  hasTrash: boolean
  trashCount: number | null
}>()
const view = defineModel<string>('view', { required: true })
const search = defineModel<string>('search', { required: true })
const copiesOnly = defineModel<boolean>('copiesOnly', { required: true })

const { t } = useT()
const { locales } = useContentLocales()
const isPhone = useIsPhone()

const parts = computed(() =>
  isPhone.value ? (['trash', 'search', 'copies'] as const) : (['search', 'copies', 'trash'] as const),
)
useKeptFocus(parts)

const localeOptions = computed(() => locales.value.map((loc) => ({ label: loc.toUpperCase(), value: loc })))
const viewOptions = computed(() => [
  { value: 'tree', label: t('tree.viewTree') },
  { value: 'list', label: t('tree.viewList') },
])
const trashLink = computed(() => `/admin/${props.collection}?${props.locale ? `locale=${props.locale}&` : ''}trash=1`)

function setLocale(loc: string | string[] | null | undefined) {
  if (typeof loc === 'string' && loc !== props.locale) void navigateTo(`/admin/${props.collection}?locale=${loc}`)
}
function setView(next: string | string[] | null | undefined) {
  if (typeof next === 'string') view.value = next
}
</script>

<template>
  <div class="list-bar">
    <KestrelUiButtonGroup
      v-if="locale"
      :model-value="locale"
      :options="localeOptions"
      :aria-label="t('a11y.contentLocale')"
      @update:model-value="setLocale"
    />
    <KestrelUiButtonGroup
      v-if="hasTree"
      :model-value="view"
      :options="viewOptions"
      :aria-label="t('tree.viewLabel')"
      @update:model-value="setView"
    />
    <template v-for="part in parts" :key="part">
      <div v-if="part === 'search'" class="list-bar__search">
        <KestrelUiTextInput
          v-model="search"
          type="search"
          icon="search"
          :aria-label="t('list.search')"
          :placeholder="t('list.searchPlaceholder')"
        />
      </div>
      <KestrelListCopyFilter v-else-if="part === 'copies'" v-model="copiesOnly" :collection="collection" />
      <KestrelUiButton
        v-else-if="hasTrash"
        :to="trashLink"
        variant="ghost"
        size="sm"
        icon="trash"
        class="list-bar__trash"
      >
        <span class="ui-button__hideable list-bar__trash-label">{{
          trashCount === null ? t('trash.title') : t('trash.entry', { n: trashCount })
        }}</span>
      </KestrelUiButton>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .list-bar {
    @include mixins.list-bar;

    &__trash {
      margin-inline-start: auto;
    }

    &__search {
      display: inline-flex;
      align-items: center;
      flex: 0 1 16rem;
      min-width: 10rem;
    }

    @media (max-width: 40rem) {
      &__search {
        flex: 1 0 100%;
      }

      &__trash-label {
        @include mixins.sr-only;
      }
    }
  }
}
</style>
