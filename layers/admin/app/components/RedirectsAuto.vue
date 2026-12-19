<script setup lang="ts">
import { useAutoRedirects } from '../composables/useAutoRedirects'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const deps = useActionDeps()
const { items, loading, error, removing, load, remove } = useAutoRedirects(deps)
const canRemove = computed(() => deps.capabilities.has('removeAutoRedirect'))
const headingId = useId()
const pending = ref<string | null>(null)

async function confirmRemove() {
  const from = pending.value
  pending.value = null
  if (from !== null) await remove(from)
}

onMounted(() => { void load() })
</script>

<template>
  <section class="redirects-auto" :aria-labelledby="headingId">
    <div class="redirects-auto__head">
      <h2 :id="headingId" class="redirects-auto__title">{{ t('redirects.auto.title') }}</h2>
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="loading" :aria-label="t('redirects.auto.refresh')" @click="load">{{ t('redirects.auto.reload') }}</KestrelUiButton>
    </div>
    <p class="redirects-auto__desc">{{ t('redirects.auto.desc') }}</p>
    <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    <p v-else-if="!loading && items.length === 0" class="redirects-auto__empty">{{ t('redirects.auto.empty') }}</p>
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
        <KestrelUiButton variant="ghost" @click="pending = null">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" @click="confirmRemove">{{ t('redirects.auto.removeConfirm') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .redirects-auto {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    margin-block-start: var(--k-space-24);

    &__head {
      @include mixins.section-head;
    }
    &__title {
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
    }
    &__desc,
    &__empty {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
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
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }
  }
}
</style>
