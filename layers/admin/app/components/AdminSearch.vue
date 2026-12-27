<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { FieldOption } from '../utils/field-component'
import { isRichtextTarget, isSearchShortcut, SEARCH_MAX_LISTED } from '../utils/admin-search'
import { apiErrorDisplay } from '../utils/api-failure'
import { compactText, technicalOf, type DisplayText } from '../utils/display-text'
import { pluralRule } from '../utils/validation-text'
import { useAdminSearch } from '#kestrel-admin/composables/useAdminSearch'
import { useSearchSources } from '#kestrel-admin/composables/useSearchSources'
import { useSettledText } from '#kestrel-admin/composables/useSettledText'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
const { open, hide, toggle } = useAdminSearch()
const query = ref('')
const list = ref<{ focus: () => void } | null>(null)
const { selection, loading, failed, truncated, retry } = useSearchSources(open, query)

const options = computed<FieldOption[]>(() =>
  selection.value.entries.map((entry) => ({
    value: entry.key,
    label: entry.label,
    group: entry.group,
    ...(entry.hint === undefined ? {} : { hint: entry.hint }),
    ...((entry.detail ?? entry.note) === undefined ? {} : { detail: entry.detail ?? entry.note }),
  })),
)
const busy = computed(() => loading.value && options.value.length === 0)
const labels = computed(() => ({
  input: t('search.input'),
  placeholder: t('search.placeholder'),
  list: t('search.results'),
  loading: t('search.searching'),
  empty: failed.value.length > 0 ? t('search.noneSearched') : t('search.none', { query: query.value.trim() }),
}))
const failure = computed<DisplayText>(() => {
  const lead = t(`search.failed_${pluralRule(lang.value, failed.value.length)}`, {
    sources: failed.value.map((source) => source.name).join(', '),
  })
  const [only] = failed.value
  if (failed.value.length === 1 && only !== undefined) return apiErrorDisplay(t, only.error, lead)
  return compactText({
    message: lead,
    technical: failed.value.flatMap((source) => technicalOf(apiErrorDisplay(t, source.error, ''))),
  })
})
const listText = (names: string[]) => names.join(', ')

const statusText = computed(() => {
  if (!open.value || query.value.trim() === '') return ''
  if (busy.value) return t('search.searching')
  const n = options.value.length
  return n === 0 ? labels.value.empty : t(`search.count_${pluralRule(lang.value, n)}`, { n })
})
const status = useSettledText(() => statusText.value, 500)

function retryAndFocus() {
  retry()
  void nextTick(() => list.value?.focus())
}

function pick(key: string) {
  const entry = selection.value.entries.find((candidate) => candidate.key === key)
  if (entry === undefined) return
  hide()
  void navigateTo(entry.to)
}

function onOpenAutoFocus(event: Event) {
  event.preventDefault()
  void nextTick(() => list.value?.focus())
}

function otherDialogOpen(): boolean {
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some(
    (dialog) => dialog.querySelector('.admin-search') === null,
  )
}

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented || !isSearchShortcut(event) || isRichtextTarget(event.target) || otherDialogOpen()) return
  event.preventDefault()
  toggle()
}

const stopOpen = watch(open, (isOpen) => {
  if (!isOpen) query.value = ''
})
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  stopOpen()
})
</script>

<template>
  <KestrelUiDialog v-model:open="open" anchor="top" :title="t('search.title')" @open-auto-focus="onOpenAutoFocus">
    <div class="admin-search">
      <KestrelUiComboboxList
        ref="list"
        :options="options"
        :chosen="[]"
        :multiple="false"
        :loading="busy"
        :load-failed="false"
        :query="query"
        :count="0"
        :labels="labels"
        stacked
        active-first
        more-below
        @update:query="query = $event"
        @pick="pick"
      >
        <template #empty="{ text }"><KestrelUiEmptyState icon="search" :title="text" /></template>
      </KestrelUiComboboxList>
      <KestrelUiLoadingText v-if="loading && !busy" silent class="admin-search__busy">{{
        t('search.searching')
      }}</KestrelUiLoadingText>
      <p v-if="selection.capped" class="admin-search__more">{{ t('search.capped') }}</p>
      <KestrelUiAlert v-if="failed.length > 0" variant="warning" class="admin-search__alert">
        <KestrelUiMessageLines :text="failure" />
        <template #actions
          ><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="retryAndFocus">{{
            t('common.retry')
          }}</KestrelUiButton></template
        >
      </KestrelUiAlert>
      <KestrelUiAlert v-if="truncated.length > 0 && query.trim() !== ''" variant="info" class="admin-search__alert">
        {{ t('search.truncated', { n: SEARCH_MAX_LISTED, sources: listText(truncated) }) }}
      </KestrelUiAlert>
      <KestrelUiLiveStatus :message="status" />
    </div>
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;
@use '../assets/scss/scroll-fade' as fade;

#{$root} {
  .admin-search {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);

    flex: 1 1 auto;
    min-block-size: 0;

    .ui-combobox__panel {
      flex: 1 1 auto;
      min-block-size: 0;
      padding: 0;
    }

    .ui-combobox__list {
      max-block-size: min(24rem, 55dvh);
      @include fade.scroll-fade(var(--k-line));

      &:last-child {
        margin-block-end: 0;
        padding-block-end: 0;
      }
    }

    &__busy,
    &__more,
    &__alert {
      flex: none;
    }

    &__busy {
      padding-inline: var(--k-space-8);
    }

    &__more {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      margin: 0;
      padding-inline: var(--k-space-8);
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__alert .ui-alert__body {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-4) var(--k-space-8);
    }
  }
}

#{$root} {
  .ui-dialog__body:has(> .admin-search) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  @media (max-width: 40rem) {
    .admin-search .ui-combobox__list {
      flex: 1 1 auto;
      min-block-size: 0;
      max-block-size: none;
    }
  }
}
</style>
