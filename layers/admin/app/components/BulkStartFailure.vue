<script setup lang="ts">
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ failure: StartFailure }>()

const { t } = useT()
</script>

<template>
  <KestrelSessionExpiredNotice v-if="failure.signedOut" :text="t('error.sessionExpired')" />
  <KestrelUiAlert v-else variant="error"><KestrelUiMessageLines :text="failure.text" /></KestrelUiAlert>
</template>
