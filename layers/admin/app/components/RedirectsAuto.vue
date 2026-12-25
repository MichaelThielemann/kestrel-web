<script setup lang="ts">
import { useAutoRedirects } from '../composables/useAutoRedirects'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const deps = useActionDeps()
const { items, loading, error, removing, load, remove } = useAutoRedirects(deps)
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
  <KestrelUiPanel class="redirects-auto" :title="t('redirects.auto.title')" flush>
    <template #help>{{ t('redirects.auto.desc') }}</template>
    <template #actions>
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="loading" :aria-label="t('redirects.auto.refresh')" @click="load">{{ t('redirects.auto.reload') }}</KestrelUiButton>
    </template>
    <KestrelUiAlert v-if="error" variant="error" band><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <KestrelUiEmptyState v-else-if="!loading && items.length === 0" class="redirects-auto__empty" icon="list" :title="t('redirects.auto.empty')" />
    <KestrelUiTableScroll v-else class="redirects-auto__scroll" :label="t('redirects.auto.title')">
      <KestrelUiTable :sticky="false" stack>
        <template #head>
          <th scope="col">{{ t('redirects.auto.from') }}</th>
          <th scope="col">{{ t('redirects.auto.to') }}</th>
          <th v-if="canRemove" scope="col" class="ui-table__col--actions"><span class="redirects-auto__vh">{{ t('a11y.rowActions') }}</span></th>
        </template>
        <template #body>
          <tr v-for="item in items" :key="item.from">
            <td><KestrelPathText :path="item.from" /></td>
            <td><KestrelPathText :path="item.to" /></td>
            <td v-if="canRemove" class="ui-table__col--actions redirects-auto__action">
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

    &__scroll {
      @media (min-width: 40.0625rem) {
        max-height: 20rem;
      }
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
