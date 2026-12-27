<script setup lang="ts">
import { missedReason, type ScheduleView } from '../utils/workflow-transitions'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '../utils/display-text'

defineProps<{
  schedules: readonly ScheduleView[]
  actionOf: (transition: string) => string
  canCancel: (transition: string) => boolean
  busy: boolean
  failure?: DisplayText | null
  locale?: string
}>()
const emit = defineEmits<{ cancel: [transition: string] }>()

const { t, lang } = useT()
const { formatMoment } = useAdminFormat()
</script>

<template>
  <KestrelUiAlert v-if="failure" variant="warning" class="workflow-schedules__failed"
    ><KestrelUiMessageLines :text="failure"
  /></KestrelUiAlert>
  <ul v-if="schedules.length" class="workflow-schedules" role="list" :aria-label="t('workflow.scheduleListLabel')">
    <li v-for="schedule in schedules" :key="schedule.id" class="workflow-schedules__item">
      <KestrelUiAlert v-if="schedule.state === 'missed'" variant="warning">
        <p>{{ t('workflow.missed', { action: actionOf(schedule.transition), when: formatMoment(schedule.at) }) }}</p>
        <KestrelUiFailureLines v-bind="missedReason(schedule.blocked, locale, t, lang)" />
        <template v-if="canCancel(schedule.transition)" #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            :disabled="busy"
            @click="emit('cancel', schedule.transition)"
            >{{ t('workflow.missedRemove') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
      <div v-else class="workflow-schedules__pending">
        <KestrelUiIcon name="clock" :size="16" />
        <span class="workflow-schedules__text">
          <span>{{
            t('workflow.scheduled', { action: actionOf(schedule.transition), when: formatMoment(schedule.at) })
          }}</span>
          <span v-if="schedule.by.name" class="workflow-schedules__by">{{
            t('workflow.scheduledBy', { name: schedule.by.name })
          }}</span>
        </span>
        <KestrelUiButton
          v-if="canCancel(schedule.transition)"
          type="button"
          variant="secondary"
          size="sm"
          :disabled="busy"
          :aria-label="
            t('workflow.unscheduleLabel', { action: actionOf(schedule.transition), when: formatMoment(schedule.at) })
          "
          @click="emit('cancel', schedule.transition)"
          >{{ t('workflow.unschedule') }}</KestrelUiButton
        >
      </div>
    </li>
  </ul>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .workflow-schedules {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    margin: 0;
    padding: var(--k-space-8) var(--k-space-12);
    border-bottom: var(--k-line) solid var(--k-border);
    list-style: none;

    &__pending {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--k-space-8);
      color: var(--k-text);
    }

    &__text {
      display: flex;
      flex: 1 1 10rem;
      flex-direction: column;
      min-width: 0;
    }

    &__failed {
      margin: var(--k-space-8) var(--k-space-12) 0;
    }

    &__by {
      color: var(--k-text-secondary);
    }
  }
}
</style>
