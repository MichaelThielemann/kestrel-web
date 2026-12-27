<script setup lang="ts">
import type { InsightsBootWarning } from '#kestrel-admin/types/api'
import { contextFields } from '#kestrel-admin/utils/boot-warning-fields'
import { useMoreBelow } from '#kestrel-admin/composables/useMoreBelow'
import { useT } from '#kestrel-admin/composables/useT'
import { seesServerDetail } from '../utils/reason-text'

const props = defineProps<{ warnings: readonly InsightsBootWarning[] }>()
const { t } = useT()
const scroll = useTemplateRef<HTMLElement>('scroll')
const more = useMoreBelow(scroll)

const faults = computed(() => props.warnings.filter((warning) => warning.note !== true))
const notes = computed(() => props.warnings.filter((warning) => warning.note === true))
const faultTitle = computed(() =>
  t(faults.value.length === 1 ? 'insights.bootWarnings.title_one' : 'insights.bootWarnings.title_other', {
    count: faults.value.length,
  }),
)
const noteTitle = computed(() =>
  t(notes.value.length === 1 ? 'insights.bootWarnings.notes_one' : 'insights.bootWarnings.notes_other', {
    count: notes.value.length,
  }),
)
const title = computed(() =>
  [...(faults.value.length ? [faultTitle.value] : []), ...(notes.value.length ? [noteTitle.value] : [])].join(' · '),
)
const managed = computed(seesServerDetail)

function keyOf(warning: InsightsBootWarning): string {
  return [warning.code, ...contextFields(warning).map((field) => field.value), warning.message].join(':')
}
</script>

<template>
  <div
    v-if="faults.length || (managed && notes.length)"
    class="insights-warnings"
    :class="{ 'insights-warnings--notes': !faults.length }"
  >
    <KestrelUiDisclosure v-if="managed" plain>
      <template #summary>
        <span class="insights-warnings__summary-label">
          <KestrelUiIcon :name="faults.length ? 'triangle-alert' : 'info'" :size="16" />
          {{ title }}
        </span>
      </template>
      <div
        ref="scroll"
        class="insights-warnings__scroll"
        :data-more="more || undefined"
        role="region"
        tabindex="0"
        :aria-label="title"
      >
        <KestrelUiHeadingHelp :name="title">
          <p class="insights-warnings__hint">
            {{ t(faults.length ? 'insights.bootWarnings.hint' : 'insights.bootWarnings.hintNotes') }}
          </p>
          <template #help>{{ t('insights.bootWarnings.help') }}</template>
        </KestrelUiHeadingHelp>
        <ul class="insights-warnings__list">
          <li v-for="warning in [...faults, ...notes]" :key="keyOf(warning)" class="insights-warnings__item">
            <KestrelUiBadge
              variant="outline"
              :tone="warning.note ? 'neutral' : 'warning'"
              wrap
              class="insights-badge"
              >{{ warning.note ? t('insights.bootWarnings.note') : warning.code }}</KestrelUiBadge
            >
            <span class="insights-warnings__message" lang="en"><KestrelUiBreakableText :text="warning.message" /></span>
            <KestrelUiFixLine v-if="warning.hint" :fix="warning.hint" lang="en" />
            <p v-if="warning.note" class="insights-warnings__hint">{{ t('insights.bootWarnings.noteHint') }}</p>
            <KestrelUiFactList v-if="contextFields(warning).length">
              <template v-for="field in contextFields(warning)" :key="field.key">
                <dt>{{ field.label ? t(field.label) : field.key }}</dt>
                <dd>
                  <KestrelUiCode plain>{{ field.value }}</KestrelUiCode>
                </dd>
              </template>
            </KestrelUiFactList>
          </li>
        </ul>
      </div>
    </KestrelUiDisclosure>
    <KestrelUiNoteLine v-else tone="warning" as="div" class="insights-warnings__referral">
      {{ faultTitle }}
      <KestrelUiFixLine :fix="t('reason.details.editor')" />
    </KestrelUiNoteLine>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;
@use '../assets/scss/scroll-fade' as fade;

#{$root} {
  .insights-warnings {
    border: 1px solid var(--k-warning-icon);
    border-radius: var(--k-radius-md);
    padding: var(--k-space-6) var(--k-space-8);

    &__summary-label {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-6);
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      .ui-icon {
        color: var(--k-warning-icon);
      }
    }

    &--notes {
      border-color: var(--k-border);

      .insights-warnings__summary-label .ui-icon {
        color: var(--k-text-secondary);
      }
    }

    &__scroll {
      @include mixins.focus-ring;
      @include fade.scroll-fade(var(--k-space-12));
      display: flex;
      flex-direction: column;
      gap: var(--k-space-12);
      max-block-size: 30vh;
      overflow-y: auto;
    }

    &__hint {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-12);
    }

    &__item {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-4);
    }

    &__message {
      overflow-wrap: break-word;
      min-width: 0;
      max-width: 100%;
    }
  }
}
</style>
