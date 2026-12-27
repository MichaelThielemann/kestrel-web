<script setup lang="ts">
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ collection: string }>()
const pressed = defineModel<boolean>({ default: false })
const { t } = useT()
const capabilities = useCapabilities()
</script>

<template>
  <KestrelUiButton
    v-if="capabilities.hasVerb(props.collection, 'listWorkingCopies')"
    type="button"
    variant="ghost"
    size="sm"
    icon="filter"
    :aria-pressed="pressed"
    data-test="working-copy-filter"
    @click="pressed = !pressed"
    >{{ t('workingCopy.filter') }}</KestrelUiButton
  >
</template>
