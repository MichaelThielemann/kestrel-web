<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { imageFailureKeys, imageFailureParts } from '../utils/image-failures'
import { noticeIcon } from '../utils/notice-icon'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const attention = useSystemAttention()
const capabilities = useCapabilities()
const causeId = useId()

const failed = computed(() => attention.answer('images')?.failed ?? null)
const loadError = ref<DisplayText | null>(null)

const mostFrequent = computed(() => {
  const counts = new Map<string, { code: string | undefined; n: number }>()
  for (const { code } of failed.value?.recent ?? []) {
    const { cause } = imageFailureKeys(code)
    counts.set(cause, { code, n: (counts.get(cause)?.n ?? 0) + 1 })
  }
  return [...counts.values()].reduce<{ code: string | undefined; n: number } | undefined>(
    (best, next) => (!best || next.n > best.n ? next : best),
    undefined,
  )?.code
})

const cause = computed(() => {
  const counted = failed.value?.recent.length ?? 0
  const partial = counted > 0 && counted < (failed.value?.variants ?? 0)
  const code = mostFrequent.value
  const canFix = capabilities.has('eventsDeliveryStatus')
  const { message, fix } = imageFailureParts(t, code, canFix)
  const newest = partial && counted === 1
  if (imageFailureKeys(code).cause === 'images.failureGeneric')
    return {
      line: t(
        newest
          ? 'images.dashCauseNewestUnknown'
          : partial
            ? 'images.dashCauseUnknownRecent'
            : 'images.dashCauseUnknown',
        { n: counted },
      ),
      fix: fix ?? (canFix ? t('error.serverLog.fix') : undefined),
    }
  return {
    line: t(newest ? 'images.dashCauseNewest' : partial ? 'images.dashCauseRecent' : 'images.dashCause', {
      n: counted,
      text: message,
    }),
    fix,
  }
})

const outcome = await attention.read('images')
if (!outcome.ok && outcome.error !== null && apiErrorCode(outcome.error) !== 'NOT_FOUND')
  loadError.value = apiErrorDisplay(t, outcome.error, t('images.dashLoadError'))
</script>

<template>
  <KestrelUiAlert v-if="loadError" variant="error" band><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>
  <div v-else-if="failed?.variants" class="dash__alert dash-images">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <div class="dash-images__text">
      <NuxtLink to="/admin/system?tab=images" class="dash__title" :aria-describedby="causeId"
        >{{ t(`images.dashFailed_${pluralRule(lang, failed.variants)}`, { n: failed.variants })
        }}<KestrelUiIcon name="chevron-right" :size="14"
      /></NuxtLink>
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
