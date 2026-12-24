<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { ImagesStatus } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { imageFailureKeys, imageFailureParts } from '../utils/image-failures'
import { noticeIcon } from '../utils/notice-icon'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()
const causeId = useId()

const failed = ref<ImagesStatus['failed'] | null>(null)
const loadError = ref<DisplayText | null>(null)

const mostFrequent = computed(() => {
  const counts = new Map<string, { code: string | undefined, n: number }>()
  for (const { code } of failed.value?.recent ?? []) {
    const { cause } = imageFailureKeys(code)
    counts.set(cause, { code, n: (counts.get(cause)?.n ?? 0) + 1 })
  }
  return [...counts.values()].reduce<{ code: string | undefined, n: number } | undefined>((best, next) => (!best || next.n > best.n ? next : best), undefined)?.code
})

const cause = computed(() => {
  const counted = failed.value?.recent.length ?? 0
  const partial = counted > 0 && counted < (failed.value?.variants ?? 0)
  const code = mostFrequent.value
  const { message, fix } = imageFailureParts(t, code, capabilities.has('eventsDeliveryStatus'))
  if (imageFailureKeys(code).cause === 'images.failureGeneric') return { line: t(partial ? 'images.dashCauseUnknownRecent' : 'images.dashCauseUnknown', { n: counted }), fix }
  return { line: t(partial ? 'images.dashCauseRecent' : 'images.dashCause', { n: counted, text: message }), fix }
})

if (capabilities.has('imagesStatus')) {
  try {
    failed.value = (await api<ImagesStatus>(capabilities.route('imagesStatus'))).failed
  } catch (e) {
    if (apiErrorCode(e) !== 'NOT_FOUND') loadError.value = apiErrorDisplay(t, e, t('images.dashLoadError'))
  }
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <KestrelUiMessageLines :text="loadError" />
  </p>
  <div v-else-if="failed?.variants" class="dash__alert dash-images">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <div class="dash-images__text">
      <NuxtLink to="/admin/system?tab=images" class="dash-images__link" :aria-describedby="causeId">{{ t(`images.dashFailed_${pluralRule(lang, failed.variants)}`, { n: failed.variants }) }}</NuxtLink>
      <div :id="causeId" class="dash-images__detail">
        <p class="dash-images__cause"><KestrelInlineCodeText :text="cause.line" /></p>
        <KestrelUiFixLine v-if="cause.fix" :fix="cause.fix" />
      </div>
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

    &__detail {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }

    &__cause {
      margin: 0;
      font-weight: var(--k-weight-regular);
    }
  }
}
</style>
