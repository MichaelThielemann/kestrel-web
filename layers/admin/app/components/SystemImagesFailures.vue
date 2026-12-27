<script setup lang="ts">
import type { ImagesFailedVariant } from '#kestrel-admin/types/api'
import { useMediaNames } from '#kestrel-admin/composables/useMediaNames'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { imageFailureKeys, imageFailureParts } from '../utils/image-failures'

const props = defineProps<{ variants: number; recent: readonly ImagesFailedVariant[] }>()

const { t, lang } = useT()
const { names, stateOf } = useMediaNames(() => props.recent.map((f) => f.mediaId))
const capabilities = useCapabilities()
const canFix = computed(() => capabilities.has('eventsDeliveryStatus'))
const partsOf = (failure: ImagesFailedVariant) => imageFailureParts(t, failure.code, canFix.value)
const saysNothing = (failure: ImagesFailedVariant) =>
  !(canFix.value && failure.error) &&
  !partsOf(failure).fix &&
  imageFailureKeys(failure.code).cause === 'images.failureGeneric'
const countKey = computed(() => {
  const form = pluralRule(lang.value, props.variants)
  return form !== 'one' && props.recent.length === 1 ? 'images.failedCountNewest' : `images.failedCount_${form}`
})
</script>

<template>
  <div class="images-failures">
    <KestrelUiEmptyState
      v-if="recent.length === 0"
      icon="check"
      :title="t('images.noFailures')"
      :description="t('images.noFailuresHint')"
    />
    <template v-else>
      <p class="images-failures__count">{{ t(countKey, { variants, shown: recent.length }) }}</p>
      <KestrelUiTableScroll :label="t('images.failedTitle')">
        <KestrelUiTable stack :sticky="false" class="images-failures__table">
          <template #head>
            <th scope="col" class="images-failures__media-col">{{ t('images.colMedia') }}</th>
            <th scope="col" class="images-failures__size-col">{{ t('images.colSizeName') }}</th>
            <th scope="col" class="images-failures__num-col" data-numeric>{{ t('images.colAttempts') }}</th>
            <th scope="col" class="images-failures__error-col">{{ t('images.colError') }}</th>
            <th scope="col" class="images-failures__when-col">{{ t('images.colWhen') }}</th>
          </template>
          <template #body>
            <tr v-for="f in recent" :key="`${f.mediaId}:${f.size}`">
              <td>
                <NuxtLink
                  v-if="names.get(f.mediaId)"
                  class="images-failures__media"
                  :to="{ path: '/admin/media', query: { file: f.mediaId } }"
                  ><KestrelUiBreakableText :text="names.get(f.mediaId) ?? ''"
                /></NuxtLink>
                <span
                  v-else-if="stateOf(f.mediaId) === 'pending'"
                  class="images-failures__media images-failures__pending"
                  data-test="name-pending"
                  ><span class="images-failures__sr">{{ t('media.loading') }}</span></span
                >
                <KestrelReplicationNote
                  v-else
                  class="images-failures__media"
                  :note="f.mediaId"
                  kind="details"
                  :summary="t(stateOf(f.mediaId) === 'missing' ? 'field.media.notFound' : 'images.fileUnknown')"
                  :label="t('images.colMedia')"
                />
              </td>
              <td class="ui-table__cell--code">{{ f.size }}</td>
              <td data-numeric>{{ f.attempts }}</td>
              <td class="images-failures__error">
                <KestrelUiEmptyText v-if="saysNothing(f)" as="span" />
                <KestrelUiFailureLines
                  v-else
                  :cause="partsOf(f).message"
                  :fix="partsOf(f).fix"
                  :server="canFix ? f.error : null"
                  :server-label="t('images.colError')"
                />
              </td>
              <td class="images-failures__when"><KestrelUiRelativeTime :at="f.updatedAt" /></td>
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
      padding: var(--k-space-8) var(--k-space-12) 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__table {
      table-layout: fixed;
      min-inline-size: 44rem;
    }

    &__media-col {
      inline-size: 26%;
    }
    &__size-col {
      inline-size: 11%;
    }
    &__num-col {
      inline-size: 10%;
    }
    &__error-col {
      inline-size: 33%;
    }
    &__when-col {
      inline-size: 20%;
    }

    &__media {
      display: inline-block;
      max-inline-size: 100%;
      min-width: 9rem;
      overflow-wrap: break-word;
      hyphens: manual;
      vertical-align: bottom;
    }

    a.images-failures__media {
      text-decoration: none;

      &:hover,
      &:focus-visible {
        text-decoration: underline;
      }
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

    &__error {
      overflow-wrap: anywhere;
    }

    @media (max-width: 40rem) {
      &__table {
        min-inline-size: 0;
      }
    }
  }
}
</style>
