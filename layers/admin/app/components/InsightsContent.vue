<script setup lang="ts">
import { useBrokenCount } from '../composables/useBrokenCount'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { count, error, pause, load } = useBrokenCount()
const loading = ref(true)
onMounted(async () => {
  await load()
  loading.value = false
})
defineExpose({ load })
</script>

<template>
  <KestrelUiPanel :title="t('insights.contentTitle')" flush>
    <KestrelPauseAlert :pause="pause" :text="error" variant="error" band @again="load()" />
    <KestrelUiStatStrip
      :label="t('insights.contentTitle')"
      :busy="loading"
      :busy-label="t('dash.loading')"
      :done-label="t('dash.loaded')"
    >
      <KestrelUiStat to="/admin/system?tab=references" :label="t('refs.title')" :value="count" :loading="loading" />
    </KestrelUiStatStrip>
  </KestrelUiPanel>
</template>
