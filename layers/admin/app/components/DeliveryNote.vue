<script setup lang="ts">
import type { WithheldRow } from '../utils/withheld-messages'
import DeliveryRows from './DeliveryRows.vue'
import RenderFailureList from './RenderFailureList.vue'
import type { RenderFailureView } from '../utils/render-failure'

withDefaults(
  defineProps<{
    tone: 'failed' | 'info'
    text: string
    cause?: string | null
    visitors?: string
    fix?: string
    server?: string
    failure?: RenderFailureView
    rows: WithheldRow[]
    more: number
  }>(),
  { cause: undefined, visitors: undefined, fix: undefined, server: undefined, failure: undefined },
)
</script>

<template>
  <div class="delivery-note" :data-tone="tone">
    <div class="delivery-note__head">
      <KestrelUiIcon :name="tone === 'failed' ? 'circle-x' : 'info'" :size="16" />
      <div class="delivery-note__text">
        <p>{{ text }} <slot /></p>
        <KestrelUiFailureLines
          v-if="cause || cause === null || (visitors && !failure) || fix || server"
          :cause="cause"
          :fix="fix"
          :server="server"
        >
          <span v-if="visitors && !failure" class="delivery-note__visitors">{{ visitors }}</span>
        </KestrelUiFailureLines>
        <RenderFailureList v-if="failure" :failure="failure"
          ><p v-if="visitors" class="delivery-note__visitors">{{ visitors }}</p></RenderFailureList
        >
      </div>
    </div>
    <DeliveryRows :rows="rows" :more="more" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-note {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__head {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      color: var(--k-text-secondary);

      > svg {
        flex: none;
        margin-top: 0.125rem;
      }
    }

    &[data-tone='failed'] .delivery-note__head {
      color: var(--k-text);

      > svg {
        color: var(--k-danger-text);
      }
    }

    &__text {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    > .delivery-rows {
      padding-inline-start: calc(var(--k-space-6) + 16px);
    }

    &__visitors {
      display: block;
      margin: 0;
    }
  }
}
</style>
