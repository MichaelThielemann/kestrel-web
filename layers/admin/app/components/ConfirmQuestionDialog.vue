<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { answerQuestion, currentQuestion } from '#kestrel-admin/composables/useConfirmQuestion'

const route = useRoute()
const pending = computed(() => currentQuestion())
const shown = shallowRef(pending.value)
watch(pending, (next) => {
  if (next !== null) shown.value = next
})
watch(
  () => route.fullPath,
  () => answerQuestion(false),
)

const keep = ref<{ focus: () => void } | null>(null)
function focusKeep(e: Event) {
  e.preventDefault()
  keep.value?.focus()
}
</script>

<template>
  <KestrelUiDialog
    v-if="shown"
    :key="shown.number"
    :open="pending !== null"
    :title="shown.question.title"
    :title-file="shown.question.file"
    :description="shown.question.text"
    nested
    ignore-double-click
    @update:open="
      (v) => {
        if (!v) answerQuestion(false)
      }
    "
    @open-auto-focus="focusKeep"
  >
    <KestrelUiAlert v-if="shown.question.warning" variant="warning">
      <template v-for="(part, i) in shown.question.warning" :key="i">
        <p v-if="typeof part === 'string'" class="confirm-question__line">{{ part }}</p>
        <KestrelUiPlaceList v-else :places="part" />
      </template>
      <KestrelUiFixLine v-if="shown.question.fix" class="confirm-question__line" :fix="shown.question.fix" />
    </KestrelUiAlert>
    <template #footer>
      <KestrelUiDialogCancel
        ref="keep"
        data-test="question-keep"
        :label="shown.question.keep"
        @cancel="answerQuestion(false)"
      />
      <KestrelUiButton
        :variant="shown.question.harmless ? 'primary' : 'danger-primary'"
        data-test="question-confirm"
        @click="$event.detail > 1 || answerQuestion(true)"
        >{{ shown.question.confirm }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.confirm-question__line {
  margin: 0;

  &:not(:first-child) {
    margin-block-start: var(--k-space-6);
  }
}
</style>
