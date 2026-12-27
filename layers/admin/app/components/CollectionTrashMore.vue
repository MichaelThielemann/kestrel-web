<script setup lang="ts">
import { computed } from 'vue'
import type { TrashMore } from '../composables/useTrashFollowUp'
import { countMessage } from '../utils/count-message'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ more: TrashMore }>()
const { t } = useT()
const sections = computed(() => [
  { key: 'translations', heading: countMessage(t, 'trash.more.translations', props.more.translations.length), rows: props.more.translations },
  { key: 'files', heading: countMessage(t, 'trash.more.files', props.more.files.length), rows: props.more.files },
].filter(({ rows }) => rows.length > 0))
</script>

<template>
  <section v-for="{ key, heading, rows } in sections" :key="key" class="trash-more" :data-test="`trash-more-${key}`">
    <h3 class="trash-more__heading">{{ heading }}</h3>
    <KestrelCollectionTrashRows :rows="rows" />
  </section>
  <KestrelUiAlert v-if="more.gone > 0" variant="warning" data-test="trash-more-gone">
    <KestrelUiMessageLines :text="{ message: t(more.gone === 1 ? 'trash.more.gone' : 'trash.more.gonePlural', { n: more.gone, places: more.places }), fix: t('trash.more.gone.fix') }" />
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.trash-more__heading {
  @include mixins.result-heading;
}
</style>
