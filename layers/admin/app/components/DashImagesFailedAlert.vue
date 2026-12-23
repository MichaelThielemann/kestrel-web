<script setup lang="ts">
import type { ImagesStatus } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { imageFailureText } from '../utils/image-failures'
import { noticeIcon } from '../utils/notice-icon'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()
const causeId = useId()

const failed = ref<ImagesStatus['failed'] | null>(null)
const loadError = ref<string | null>(null)

const cause = computed(() => {
  const counts = new Map<string, number>()
  for (const f of failed.value?.recent ?? []) counts.set(f.code, (counts.get(f.code) ?? 0) + 1)
  const [code] = [...counts].reduce((best, next) => (next[1] > best[1] ? next : best), ['', 0])
  return imageFailureText(t, code, capabilities.has('eventsDeliveryStatus'))
})

if (capabilities.has('imagesStatus')) {
  try {
    failed.value = (await api<ImagesStatus>(capabilities.route('imagesStatus'))).failed
  } catch (e) {
    if (apiErrorCode(e) !== 'NOT_FOUND') loadError.value = apiErrorText(t, e, t('images.dashLoadError'))
  }
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <span>{{ loadError }}</span>
  </p>
  <div v-else-if="failed?.variants" class="dash__alert dash-images">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <div class="dash-images__text">
      <NuxtLink to="/admin/system?tab=images" class="dash-images__link" :aria-describedby="causeId">{{ t(`images.dashFailed_${pluralRule(lang, failed.variants)}`, { n: failed.variants }) }}</NuxtLink>
      <p :id="causeId" class="dash-images__cause"><KestrelInlineCodeText :text="t('images.dashCause', { text: cause })" /></p>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .dash-images {
    &__text {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      min-width: 0;
    }

    &__link {
      align-self: flex-start;
      color: inherit;
      font-weight: var(--k-weight-semibold);
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    &__cause {
      margin: 0;
    }
  }
}
</style>
