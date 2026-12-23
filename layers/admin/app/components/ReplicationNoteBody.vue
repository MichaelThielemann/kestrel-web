<script setup lang="ts">
import type { ReplicationNoteBody } from '../utils/replication-note-body'

const props = defineProps<{ body: ReplicationNoteBody, summaryId?: string, compact?: boolean }>()

const brief = computed(() => props.compact && props.body.brief)
const paragraphs = computed(() => (brief.value ? [props.body.lead] : [props.body.lead, ...props.body.more]))
const facts = computed(() => (brief.value ? props.body.facts.filter((fact) => !fact.copy) : props.body.facts))
</script>

<template>
  <div :id="brief ? summaryId : undefined" class="replication-body">
    <div :id="brief ? undefined : summaryId" class="replication-note__summary">
      <p v-for="(text, n) in paragraphs" :key="n"><KestrelInlineCodeText :text="text" />{{ n < paragraphs.length - 1 ? ' ' : '' }}</p>
    </div>
    <dl v-if="facts.length" class="replication-body__facts">
      <div v-for="fact in facts" :key="fact.label" class="replication-body__fact">
        <dt>{{ brief ? fact.briefLabel ?? fact.label : fact.label }}</dt>
        <dd>
          <template v-if="fact.copy">
            <KestrelReplicationCode :value="fact.value" />
            <KestrelReplicationCopy :value="fact.value" :name="fact.label" />
          </template>
          <template v-else>{{ fact.value }}</template>
        </dd>
      </div>
    </dl>
    <p v-if="brief && body.briefWarning" class="replication-body__warning">{{ body.briefWarning }}</p>
    <template v-if="!brief">
      <p v-if="body.factsWarning" class="replication-body__warning">{{ body.factsWarning }}</p>
      <template v-if="body.procedure">
        <h3 class="replication-body__title">{{ body.procedure.title }}</h3>
        <p v-for="(loss, n) in body.procedure.losses" :key="n" class="replication-body__warning">{{ loss }}</p>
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
      </template>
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
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
  }

  &__fact {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--k-space-8);

    dt {
      color: var(--k-text-secondary);
    }

    dd {
      display: flex;
      align-items: center;
      gap: var(--k-space-4);
      min-width: 0;
    }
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
