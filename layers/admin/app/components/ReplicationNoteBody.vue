<script setup lang="ts">
import type { ReplicationNoteBody } from '../utils/replication-note-body'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const props = defineProps<{ body: ReplicationNoteBody; summaryId?: string; compact?: boolean; among?: boolean }>()

const brief = computed(() => props.compact && props.body.brief)
const message = computed(() => [props.body.lead, ...(brief.value ? [] : props.body.more), ...props.body.effects])
const fix = computed(() => (brief.value ? undefined : props.body.fix))
</script>

<template>
  <div :id="compact ? summaryId : undefined" class="replication-body">
    <div :id="compact ? undefined : summaryId" class="replication-note__summary">
      <p v-for="(text, n) in message" :key="n" :class="{ 'replication-body__title': among && n === 0 }">
        <KestrelInlineCodeText :text="text" />{{ n < message.length - 1 ? ' ' : '' }}
      </p>
    </div>
    <template v-if="compact">
      <p v-if="body.untilRestart" class="replication-body__warning">{{ body.untilRestart }}</p>
    </template>
    <template v-if="!compact && !body.procedure">
      <p v-for="(consequence, n) in body.consequences" :key="n" class="replication-body__warning">{{ consequence }}</p>
    </template>
    <KestrelUiFixLine v-if="fix" :fix="fix" />
    <template v-if="!compact">
      <KestrelUiFactList v-if="body.facts.length" class="replication-body__facts" labels="secondary">
        <div v-for="fact in body.facts" :key="fact.label">
          <dt>{{ fact.label }}</dt>
          <dd>
            <template v-if="fact.copy">
              <KestrelReplicationCode :value="fact.value" plain />
              <KestrelReplicationCopy :value="fact.value" :name="fact.label" />
            </template>
            <template v-else>{{ fact.value }}</template>
          </dd>
        </div>
      </KestrelUiFactList>
      <p v-if="body.untilRestart" class="replication-body__warning">{{ body.untilRestart }}</p>
      <KestrelUiDisclosure
        v-if="body.procedure"
        class="replication-body__guide"
        :label="`${t('replication.note.guide')}: ${body.procedure.title}`"
        plain
      >
        <template #summary>{{ t('replication.note.guide') }}</template>
        <div class="replication-body__steps-box">
          <h3 class="replication-body__title">{{ body.procedure.title }}</h3>
          <p v-for="(consequence, n) in body.consequences" :key="n" class="replication-body__warning">
            {{ consequence }}
          </p>
          <template v-for="(list, l) in body.procedure.lists" :key="l">
            <h4 v-if="list.heading" class="replication-body__heading">{{ list.heading }}</h4>
            <ol class="replication-body__steps">
              <li v-for="(step, s) in list.steps" :key="s">
                <KestrelInlineCodeText :text="step.text" />
                <div v-if="step.command" class="replication-body__command">
                  <KestrelReplicationCommand :command="step.command" />
                  <KestrelReplicationCopy :value="step.command" :name="body.procedure.name" />
                </div>
              </li>
            </ol>
          </template>
        </div>
      </KestrelUiDisclosure>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .replication-body {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  min-width: 0;

  p,
  dl,
  dd {
    margin: 0;
  }

  .replication-note__summary {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
  }

  &__facts {
    align-items: baseline;

    @media (max-width: 40rem) {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  &__facts dd {
    display: flex;
    align-items: center;
    gap: var(--k-space-4);
  }

  &__steps-box {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    padding-block-start: var(--k-space-6);
  }

  &__warning {
    font-weight: var(--k-weight-medium);
  }

  &__title,
  &__heading {
    margin: var(--k-space-4) 0 0;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-semibold);
  }

  &__heading {
    font-weight: var(--k-weight-medium);
  }

  &__steps {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    margin: 0;
    padding-inline-start: var(--k-space-20);
    list-style: decimal outside;
  }

  &__command {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);

    .replication-command {
      min-width: 0;
    }
  }
}
</style>
