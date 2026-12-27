<script setup lang="ts">
import { ref } from 'vue'
import { useHiddenBelow } from '#kestrel-admin/composables/useHiddenBelow'
import { useT } from '#kestrel-admin/composables/useT'
import { formatCount } from '../utils/count-format'
import type { RestoredNotice } from '../utils/restore-notes'

const ENTRIES_SHOWN = 5

const props = defineProps<{ notice: RestoredNotice }>()

const { t, lang } = useT()
const list = ref<HTMLElement | null>(null)
const below = useHiddenBelow(list, '.ui-reference-list__item', () => props.notice.refs)
</script>

<template>
  <KestrelUiNoteLine :tone="notice.tone ?? 'warning'" size="sm" as="div" class="restore-notice">
    <KestrelUiMessageLines :text="notice">
      <template v-if="notice.refs?.length" #facts>
        <div ref="list" class="restore-notice__entries">
          <KestrelReferrerList :refs="notice.refs" :limit="ENTRIES_SHOWN" />
        </div>
        <p v-if="below > 0" class="restore-notice__below" aria-hidden="true">
          {{ t('list.publishMore', { n: formatCount(below, lang) }) }}
        </p>
      </template>
    </KestrelUiMessageLines>
  </KestrelUiNoteLine>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.restore-notice {
  margin: 0;
}

.restore-notice__entries {
  @include mixins.result-list;
  @include mixins.focus-room;
}

.restore-notice__below {
  margin: var(--k-space-6) 0 0;
}
</style>
