<script setup lang="ts">
import { codeSegments } from '../utils/export-messages'
import { useT } from '#kestrel-admin/composables/useT'

const props = withDefaults(defineProps<{ text: string; label?: string }>(), { label: undefined })

const { t } = useT()
const name = computed(() =>
  props.label === undefined
    ? undefined
    : `${t('reason.serverMessage')}: ${codeSegments(props.label)
        .map((run) => run.text)
        .join('')}`,
)
</script>

<template>
  <KestrelUiDisclosure class="server-message" :label="name" plain>
    <template #summary>{{ t('reason.serverMessage') }}</template>
    <KestrelUiCopyBox :text="text" :copy-label="t('reason.serverMessageCopy')" />
  </KestrelUiDisclosure>
</template>
