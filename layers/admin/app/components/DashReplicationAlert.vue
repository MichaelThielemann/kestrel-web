<script setup lang="ts">
import type { ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const note = ref<string | null>(null)
const loadError = ref<string | null>(null)
const detailId = useId()

try {
  const status = await api<ReplicationStatusWithNote>(capabilities.route('replicationStatus'))
  if (typeof status.note === 'string') note.value = status.note
} catch (e) {
  if (apiErrorCode(e) !== 'NOT_FOUND') loadError.value = apiErrorText(t, e, t('replication.dashLoadError'))
}
</script>

<template>
  <p v-if="loadError" class="dash__alert" role="alert">
    <KestrelUiIcon name="triangle-alert" :size="18" />
    <span>{{ loadError }}</span>
  </p>
  <div v-else-if="note !== null" class="dash__alert dash-replication">
    <KestrelUiIcon name="triangle-alert" :size="18" />
    <span class="dash-replication__text">
      <NuxtLink to="/admin/system?tab=replication" class="dash-replication__link" :aria-describedby="detailId">{{ t('dash.replicationNote') }}</NuxtLink>
      <span :id="detailId" class="dash-replication__detail">{{ note }}</span>
    </span>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .dash__alert.dash-replication {
    align-items: flex-start;
    max-width: 100%;

    .ui-icon {
      flex: 0 0 auto;
      margin-top: 2px;
    }
  }

  .dash-replication {
    &__text {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      min-width: 0;
    }

    &__link {
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    &__detail {
      font-weight: var(--k-weight-regular);
      overflow-wrap: anywhere;
    }
  }
}
</style>
