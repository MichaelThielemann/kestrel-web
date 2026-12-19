<script setup lang="ts">
import type { ImagesFailedVariant } from '#kestrel-admin/types/api'
import { useMediaNames } from '#kestrel-admin/composables/useMediaNames'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ variants: number, recent: readonly ImagesFailedVariant[] }>()

const { t } = useT()
const { names, status } = useMediaNames(() => props.recent.map((f) => f.mediaId))

</script>

<template>
  <div class="images-failures">
    <KestrelUiEmptyState v-if="recent.length === 0" icon="check" :title="t('images.noFailures')" :description="t('images.noFailuresHint')" />
    <template v-else>
      <p class="images-failures__count">{{ t('images.failedCount', { variants, shown: recent.length }) }}</p>
      <KestrelUiTableScroll class="images-failures__scroll" :label="t('images.failedTitle')">
        <KestrelUiTable :sticky="false">
          <template #head>
            <th scope="col">{{ t('images.colMedia') }}</th>
            <th scope="col">{{ t('images.colSizeName') }}</th>
            <th scope="col">{{ t('images.colAttempts') }}</th>
            <th scope="col">{{ t('images.colError') }}</th>
            <th scope="col">{{ t('images.colWhen') }}</th>
          </template>
          <template #body>
            <tr v-for="f in recent" :key="`${f.mediaId}:${f.size}`">
              <td>
                <NuxtLink v-if="names.get(f.mediaId)" class="images-failures__media" :to="{ path: '/admin/media', query: { file: f.mediaId } }">{{ names.get(f.mediaId) }}</NuxtLink>
                <span v-else-if="status === 'loading'" class="images-failures__media images-failures__pending" data-test="name-pending"><span class="images-failures__sr">{{ t('media.loading') }}</span></span>
                <KestrelReplicationNote v-else class="images-failures__media" :note="f.mediaId" :summary="t(status === 'ready' ? 'images.fileDeleted' : 'images.fileUnknown')" />
              </td>
              <td>{{ f.size }}</td>
              <td class="images-failures__num">{{ f.attempts }}</td>
              <td class="images-failures__error">
                <KestrelReplicationNote v-if="f.error" :note="f.error" :summary="t('images.failureGeneric')" />
                <template v-else>—</template>
              </td>
              <td class="images-failures__when"><KestrelUiRelativeTime :at="f.updatedAt" stacked /></td>
            </tr>
          </template>
        </KestrelUiTable>
      </KestrelUiTableScroll>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .images-failures {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);

    &__count {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__scroll {
      max-height: 18rem;
    }

    &__media {
      display: inline-block;
      min-width: 9rem;
      overflow-wrap: break-word;
      vertical-align: bottom;
    }

    &__pending {
      display: block;
      block-size: var(--k-leading-md);
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-subtle);
    }

    &__sr {
      @include mixins.sr-only;
    }

    &__num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    &__error {
      min-width: 14rem;
      overflow-wrap: anywhere;
    }

    &__when {
      white-space: nowrap;
    }
  }
}
</style>
