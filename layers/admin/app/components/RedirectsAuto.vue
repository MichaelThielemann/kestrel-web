<script setup lang="ts">
import { useAutoRedirects } from '../composables/useAutoRedirects'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'

const { t } = useT()
const deps = useActionDeps()
const { items, loading, error, removing, load, remove } = useAutoRedirects(deps)
const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(load, () => error.value !== '', panel)
const canRemove = computed(() => deps.capabilities.has('removeAutoRedirect'))
const pending = ref<string | null>(null)

async function confirmRemove() {
  const from = pending.value
  pending.value = null
  if (from !== null) await remove(from)
}

onMounted(() => { void load() })
</script>

<template>
  <KestrelUiPanel ref="panel" class="redirects-auto" :title="t('redirects.auto.title')" flush>
    <template #help>{{ t('redirects.auto.desc') }}</template>
    <template #actions>
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="loading" :aria-label="t('redirects.auto.refresh')" @click="load">{{ t('redirects.auto.reload') }}</KestrelUiButton>
    </template>
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiAlert v-if="error" variant="error" band>
      <KestrelUiMessageLines :text="error" />
      <template #actions><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="reloading" @click="reload">{{ t('common.retry') }}</KestrelUiButton></template>
    </KestrelUiAlert>
    <KestrelUiEmptyText v-else-if="!loading && items.length === 0" class="redirects-auto__empty">{{ t('redirects.auto.empty') }}</KestrelUiEmptyText>
    <KestrelUiTableScroll v-else class="redirects-auto__scroll" :label="t('redirects.auto.title')">
      <KestrelUiTable :sticky="false">
        <template #head>
          <th scope="col">{{ t('redirects.auto.from') }}</th>
          <th scope="col">{{ t('redirects.auto.to') }}</th>
          <th v-if="canRemove" scope="col"><span class="redirects-auto__vh">{{ t('a11y.rowActions') }}</span></th>
        </template>
        <template #body>
          <tr v-for="item in items" :key="item.from">
            <td class="redirects-auto__path">{{ item.from }}</td>
            <td class="redirects-auto__path">{{ item.to }}</td>
            <td v-if="canRemove" class="redirects-auto__action">
              <KestrelUiButton
                type="button"
                variant="danger-ghost"
                size="sm"
                icon="trash"
                :loading="removing === item.from"
                :disabled="removing !== null"
                :aria-label="t('redirects.auto.remove', { from: item.from })"
                @click="pending = item.from"
              />
            </td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
    <KestrelUiDialog :open="pending !== null" :title="t('redirects.auto.confirmTitle')" :description="t('redirects.auto.confirm', { from: pending ?? '' })" @update:open="(open) => { if (!open) pending = null }">
      <template #footer>
        <KestrelUiDialogCancel @cancel="pending = null" />
        <KestrelUiButton variant="danger-primary" @click="confirmRemove">{{ t('redirects.auto.removeConfirm') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .redirects-auto {
    border-block-start: var(--k-line) solid var(--k-border);

    &__empty {
      padding: var(--k-space-8) var(--k-space-12);
    }
    &__scroll {
      max-height: 20rem;
    }
    &__path {
      overflow-wrap: anywhere;
    }
    &__action {
      width: 1%;
      white-space: nowrap;
    }
    &__vh {
      @include mixins.sr-only;
    }
  }
}
</style>
