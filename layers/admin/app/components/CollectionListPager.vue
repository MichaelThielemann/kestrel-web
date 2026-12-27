<script setup lang="ts">
import { computed } from 'vue'
import { perPageOptionsFor } from '#kestrel-admin/utils/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{
  page: number
  totalPages: number
  total: number
  perPage: number
  maxLimit?: number
  hits?: number
  hitsOnPage?: boolean
}>()
const emit = defineEmits<{ 'update:page': [page: number]; 'update:perPage': [perPage: number] }>()

const { t, lang } = useT()

const perPageId = useId()
const perPageOptions = computed(() =>
  perPageOptionsFor(props.maxLimit).map((n) => ({ label: String(n), value: String(n) })),
)
const perPageModel = computed<string>({
  get: () => String(props.perPage),
  set: (v) => emit('update:perPage', Number(v)),
})

const pageText = computed(() => {
  const { page, totalPages, total, hits, hitsOnPage } = props
  if (hits === undefined) return t('list.page', { page, totalPages, total })
  const one = pluralRule(lang.value, hits) === 'one'
  const key = hitsOnPage
    ? one
      ? 'list.pageHitsOnPage_one'
      : 'list.pageHitsOnPage_other'
    : one
      ? 'list.pageHits_one'
      : 'list.pageHits_other'
  return t(key, { page, totalPages, hits })
})

function prev() {
  if (props.page > 1) emit('update:page', props.page - 1)
}
function next() {
  if (props.page < props.totalPages) emit('update:page', props.page + 1)
}
</script>

<template>
  <div class="list__pager" data-toast-clear>
    <KestrelUiButton type="button" size="sm" :disabled="page <= 1" @click="prev">{{ t('list.prev') }}</KestrelUiButton>
    <span class="list__page">{{ pageText }}</span>
    <KestrelUiButton type="button" size="sm" :disabled="page >= totalPages" @click="next">{{
      t('list.next')
    }}</KestrelUiButton>
    <span v-if="perPageOptions.length === 1" class="list__perpage" data-test="per-page-fixed">
      <span class="list__perpage-label">{{ t('list.perPage') }}</span>
      <span class="list__perpage-value">{{ perPage }}</span>
    </span>
    <label v-else class="list__perpage" :for="perPageId">
      <span class="list__perpage-label">{{ t('list.perPage') }}</span>
      <KestrelUiSelect
        :id="perPageId"
        v-model="perPageModel"
        slim
        :options="perPageOptions"
        :aria-label="t('list.perPage')"
      />
    </label>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .list {
    &__pager {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-8);
    }
    &__page {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);

      @media (max-width: 48rem) {
        order: 2;
        flex: 1 0 100%;
      }
    }

    &__perpage-value {
      color: var(--k-text);
    }

    &__perpage {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: var(--k-space-6);
      margin-inline-start: auto;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);

      @media (max-width: 48rem) {
        order: 1;
      }
    }
  }
}
</style>
