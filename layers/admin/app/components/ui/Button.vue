<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useAttrs, watch } from 'vue'
import type { IconName } from '../../utils/icons'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-ghost' | 'icon' | 'bare'
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    icon?: IconName
    to?: string
    wrap?: boolean
  }>(),
  { variant: 'secondary', type: 'button', disabled: false, loading: false, wrap: false },
)

defineOptions({ inheritAttrs: false })

const attrs = useAttrs()

function inertLinkAttrs(): Record<string, unknown> {
  return Object.fromEntries(Object.entries(attrs).filter(([name]) => !name.startsWith('onClick')))
}

const unstyled = computed(() => props.variant === 'icon' || props.variant === 'bare')

const classes = computed(() => {
  if (props.variant === 'icon') return ['ui-button--icon', props.size ? `ui-button--icon-${props.size}` : null]
  if (props.variant === 'bare') return ['ui-button--bare']
  return ['ui-button', `ui-button--${props.variant}`, `ui-button--${props.size ?? 'md'}`, props.wrap ? 'ui-button--wrap' : null]
})

const el = ref<HTMLElement | { $el: HTMLElement } | null>(null)

function focusTarget(): HTMLElement | null {
  const node = el.value
  if (!node) return null
  return '$el' in node ? node.$el : node
}

function focus(options?: FocusOptions): void {
  focusTarget()?.focus(options)
}

const blocked = computed(() => props.loading && !props.disabled)

const buttonAttrs = (): Record<string, unknown> => {
  if (!blocked.value) return attrs
  const kept = Object.entries(attrs).filter(([name]) => !/^onClick.*Capture/.test(name))
  return { ...Object.fromEntries(kept), 'aria-disabled': true }
}

function swallowWhileBlocked(event: Event): void {
  if (!blocked.value) return
  event.preventDefault()
  event.stopImmediatePropagation()
}

let guarded: HTMLElement | null = null
function guard(node: HTMLElement | null): void {
  guarded?.removeEventListener('click', swallowWhileBlocked, true)
  guarded = node
  guarded?.addEventListener('click', swallowWhileBlocked, true)
}
const stopGuard = watch(() => focusTarget(), guard, { flush: 'post', immediate: false })
onMounted(() => guard(focusTarget()))
onUnmounted(() => {
  stopGuard()
  guard(null)
})

defineExpose({ focus })
</script>

<template>
  <a
    v-if="to && disabled"
    ref="el"
    v-bind="inertLinkAttrs()"
    role="link"
    tabindex="-1"
    aria-disabled="true"
    :class="[classes, 'ui-button--disabled']"
    @click.prevent
  >
    <KestrelUiIcon v-if="icon" :name="icon" class="ui-button__icon" />
    <template v-if="$slots.default">
      <span v-if="!unstyled" class="ui-button__label"><slot /></span>
      <slot v-else />
    </template>
  </a>
  <NuxtLink
    v-else-if="to"
    ref="el"
    :to="to"
    v-bind="$attrs"
    :class="classes"
  >
    <KestrelUiIcon v-if="icon" :name="icon" class="ui-button__icon" />
    <template v-if="$slots.default">
      <span v-if="!unstyled" class="ui-button__label"><slot /></span>
      <slot v-else />
    </template>
  </NuxtLink>
  <button
    v-else
    ref="el"
    :type="type"
    v-bind="buttonAttrs()"
    :class="[classes, { 'ui-button--disabled': disabled && !loading }]"
    :disabled="disabled"
    :aria-busy="loading || undefined"
  >
    <KestrelUiSpinner v-if="loading" class="ui-button__spinner" />
    <KestrelUiIcon v-else-if="icon" :name="icon" class="ui-button__icon" />
    <template v-if="$slots.default">
      <span v-if="!unstyled" class="ui-button__label"><slot /></span>
      <slot v-else />
    </template>
  </button>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

$disabled: ':is(.ui-button--disabled, :disabled:not([aria-busy="true"]))';

#{$root-where} {
  .ui-button {
    @include mixins.focus-ring;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    font-weight: var(--weight-medium);
    line-height: 1;
    text-decoration: none;
    transition:
      background-color var(--motion-fast) var(--ease-standard),
      border-color var(--motion-fast) var(--ease-standard);

    &--sm {
      padding: var(--space-1) var(--space-2);
      font-size: var(--text-sm);
    }
    &--md {
      padding: var(--space-2) var(--space-4);
      font-size: var(--text-base);
    }
    &--lg {
      padding: var(--space-3) var(--space-5);
      font-size: var(--text-lg);
    }

    &--wrap {
      max-inline-size: 100%;
      line-height: var(--leading-normal);
      text-align: start;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    &--primary,
    &--danger {
      &:focus-visible {
        outline-color: var(--color-focus-on-fill);
      }
    }

    &--primary {
      background: var(--color-primary);
      color: var(--color-on-primary);

      &:hover:not(:disabled, .ui-button--disabled, [aria-busy='true']) {
        background: var(--color-primary-hover);
      }
    }
    &--secondary {
      background: var(--color-surface);
      color: var(--color-text);
      border-color: var(--color-control-border, var(--color-border-strong));

      &:hover:not(:disabled, .ui-button--disabled, [aria-busy='true']) {
        background: var(--color-surface-2);
        border-color: var(--color-border-strong);
      }
    }
    &--ghost {
      background: transparent;
      color: var(--color-text);

      &:hover:not(:disabled, .ui-button--disabled, [aria-busy='true']) {
        background: var(--color-hover);
      }
    }
    &--danger {
      background: var(--color-danger-solid);
      color: var(--color-on-danger);

      &:hover:not(:disabled, .ui-button--disabled, [aria-busy='true']) {
        filter: brightness(0.93);
      }
    }
    &--danger-ghost {
      background: transparent;
      color: var(--color-danger);

      &:hover:not(:disabled, .ui-button--disabled, [aria-busy='true']) {
        background: var(--color-danger-soft, var(--color-hover));
      }
    }

    &#{$disabled} {
      background: var(--color-disabled-bg);
      border-color: transparent;
      color: var(--color-disabled-text);
      cursor: not-allowed;
    }
    &--secondary#{$disabled} {
      background: transparent;
      border-color: var(--color-disabled-border);
    }
    &--ghost#{$disabled},
    &--danger-ghost#{$disabled} {
      background: transparent;
    }
    &--danger-ghost#{$disabled} {
      color: var(--color-disabled-icon);
    }
  }

  :is(.ui-button, .ui-button--icon, .ui-button--bare)[aria-busy='true'] {
    cursor: progress;

    > * {
      opacity: 0.6;
    }
  }
  .ui-button--primary[aria-busy='true'] {
    background: color-mix(in srgb, var(--color-primary) 60%, transparent);
  }
  .ui-button--danger[aria-busy='true'] {
    background: color-mix(in srgb, var(--color-danger-solid) 60%, transparent);
  }
  :is(.ui-button--primary, .ui-button--danger)[aria-busy='true']:focus-visible {
    outline-color: var(--color-focus);
    outline-offset: 2px;
  }
  .ui-button--secondary[aria-busy='true'] {
    background: color-mix(in srgb, var(--color-surface) 60%, transparent);
    border-color: color-mix(in srgb, var(--color-control-border, var(--color-border-strong)) 60%, transparent);
  }
}

#{$root} :where(.ui-button--icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 1.5rem;
  min-block-size: 1.5rem;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}
#{$root} :where(.ui-button--icon-sm) {
  min-inline-size: 1.5rem;
  min-block-size: 1.5rem;
}
#{$root} :where(.ui-button--icon-md) {
  min-inline-size: 2rem;
  min-block-size: 2rem;
}
#{$root} :where(.ui-button--icon-lg) {
  min-inline-size: 2.5rem;
  min-block-size: 2.5rem;
}
#{$root} :where(.ui-button--icon:hover:not(:disabled, .ui-button--disabled, [aria-busy='true'])) {
  color: var(--color-text);
}
#{$root} :where(.ui-button--icon:is(.ui-button--disabled, :disabled:not([aria-busy='true']))) {
  color: var(--color-disabled-icon);
  cursor: not-allowed;
}

#{$root} :where(.ui-button--bare) {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: inherit;
  text-decoration: none;
  cursor: pointer;
}
#{$root} :where(.ui-button--bare:is(.ui-button--disabled, :disabled:not([aria-busy='true']))) {
  cursor: not-allowed;
}

#{$root-where} {
  .ui-button--icon,
  .ui-button--bare {
    @include mixins.focus-ring;
  }
}
</style>
