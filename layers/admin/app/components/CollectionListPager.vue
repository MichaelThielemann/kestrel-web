<script setup lang="ts">
import { computed } from 'vue'
import { PER_PAGE_OPTIONS } from '#kestrel-admin/utils/kestrel'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{ page: number; totalPages: number; total: number; perPage: number; hits?: number }>()
const emit = defineEmits<{ 'update:page': [page: number]; 'update:perPage': [perPage: number] }>()

const { t, lang } = useT()

const perPageId = useId()
const perPageOptions = PER_PAGE_OPTIONS.map((n) => ({ label: String(n), value: String(n) }))
const perPageModel = computed<string>({
  get: () => String(props.perPage),
  set: (v) => emit('update:perPage', Number(v)),
})

function prev() {
  if (props.page > 1) emit('update:page', props.page - 1)
}
function next() {
  if (props.page < props.totalPages) emit('update:page', props.page + 1)
}
</script>

<template>
  <div class="list__pager">
    <KestrelUiButton type="button" size="sm" :disabled="page <= 1" @click="prev">{{ t('list.prev') }}</KestrelUiButton>
    <span class="list__page">{{ hits === undefined ? t('list.page', { page, totalPages, total }) : t(`list.pageHits_${pluralRule(lang, hits)}`, { page, totalPages, hits }) }}</span>
    <KestrelUiButton type="button" size="sm" :disabled="page >= totalPages" @click="next">{{ t('list.next') }}</KestrelUiButton>
    <label class="list__perpage" :for="perPageId">
      <span class="list__perpage-label">{{ t('list.perPage') }}</span>
      <KestrelUiSelect :id="perPageId" v-model="perPageModel" slim :options="perPageOptions" :aria-label="t('list.perPage')" />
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
    }
  }
}
</style>
