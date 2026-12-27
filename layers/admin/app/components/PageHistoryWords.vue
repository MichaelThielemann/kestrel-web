<script setup lang="ts">
import { foldWords, splitEdges, type WordOp } from '../utils/revision-word-diff'
import { pluralRule } from '../utils/validation-text'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ ops: readonly WordOp[] }>()
const { t, lang } = useT()

const runs = computed(() => foldWords(props.ops))
const opened = ref<ReadonlySet<number>>(new Set())
const root = ref<HTMLElement | null>(null)
async function open(index: number): Promise<void> {
  opened.value = new Set([...opened.value, index])
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-fold="${index}"]`)?.focus()
}
watch(
  () => props.ops,
  () => {
    opened.value = new Set()
  },
)
</script>

<template>
  <p ref="root" class="history-words" data-sets-width>
    <template v-for="(run, index) in runs" :key="index">
      <template v-if="run.kind === 'added' || run.kind === 'removed'"
        ><template v-for="edges in [splitEdges(run.text)]" :key="edges.core"
          >{{ edges.lead
          }}<ins v-if="run.kind === 'added' && edges.core" class="history-words__added"
            ><span class="history-words__sr">{{ t('revisions.wordAddedStart') }}</span
            >{{ edges.core }}<span class="history-words__sr">{{ t('revisions.wordEnd') }}</span></ins
          ><del v-else-if="run.kind === 'removed' && edges.core" class="history-words__removed"
            ><span class="history-words__sr">{{ t('revisions.wordRemovedStart') }}</span
            >{{ edges.core }}<span class="history-words__sr">{{ t('revisions.wordEnd') }}</span></del
          >{{ edges.trail }}</template
        ></template
      >
      <template v-else-if="run.kind === 'folded' && !opened.has(index)">
        <KestrelUiButton variant="secondary" size="sm" wrap class="history-words__fold" @click="open(index)">{{
          t(pluralRule(lang, run.words) === 'one' ? 'revisions.wordsFolded_one' : 'revisions.wordsFolded', {
            n: run.words,
          })
        }}</KestrelUiButton>
      </template>
      <span v-else-if="run.kind === 'folded'" :data-fold="index" tabindex="-1">{{ run.text }}</span>
      <template v-else>{{ run.text }}</template>
    </template>
  </p>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.history-words {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  color: var(--k-text);
}
.history-words__added,
.history-words__removed {
  border-radius: var(--k-radius-sm);
  padding-inline: 1px;
}
.history-words__added {
  background: var(--k-success-tint);
  color: var(--k-success-text);
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
}
.history-words__removed {
  background: var(--k-danger-tint);
  color: var(--k-danger-text);
  text-decoration: line-through;
  text-decoration-thickness: 2px;
}
.history-words__removed + .history-words__added {
  margin-inline-start: var(--k-space-4);
}
.history-words__fold {
  margin-inline: var(--k-space-2);
}
.history-words__sr {
  @include mixins.sr-only;
}
</style>
