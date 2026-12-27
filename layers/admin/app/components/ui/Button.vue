<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useAttrs, watch } from 'vue'
import type { IconName } from '../../utils/icons'

const props = withDefaults(
  defineProps<{
    variant?:
      | 'primary'
      | 'secondary'
      | 'ghost'
      | 'quiet'
      | 'danger'
      | 'danger-primary'
      | 'danger-ghost'
      | 'icon'
      | 'icon-danger'
      | 'bare'
    size?: 'xs' | 'sm' | 'md' | 'lg'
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

const iconOnly = computed(() => props.variant === 'icon' || props.variant === 'icon-danger')
const unstyled = computed(() => iconOnly.value || props.variant === 'bare')

const classes = computed(() => {
  const loading = props.loading ? 'ui-button--loading' : null
  if (iconOnly.value)
    return [
      'ui-button--icon',
      props.variant === 'icon-danger' ? 'ui-button--icon-danger' : null,
      props.size ? `ui-button--icon-${props.size}` : null,
      loading,
    ]
  if (props.variant === 'bare') return ['ui-button--bare', loading]
  return [
    loading,
    'ui-button',
    `ui-button--${props.variant}`,
    `ui-button--${props.size === 'xs' ? 'sm' : (props.size ?? 'md')}`,
    props.wrap ? 'ui-button--wrap' : null,
  ]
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

const ariaDisabled = () => attrs['aria-disabled'] === true || attrs['aria-disabled'] === 'true'
const isBlocked = () => (props.loading && !props.disabled) || ariaDisabled()
const busy = computed(() => props.loading || attrs['aria-busy'] === true || attrs['aria-busy'] === 'true')

const buttonAttrs = (): Record<string, unknown> => {
  if (!isBlocked()) return attrs
  const kept = Object.entries(attrs).filter(([name]) => !/^onClick.*Capture/.test(name))
  return { ...Object.fromEntries(kept), 'aria-disabled': true }
}

function swallowWhileBlocked(event: Event): void {
  if (!isBlocked()) return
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
  <NuxtLink v-else-if="to" ref="el" :to="to" v-bind="$attrs" :class="classes">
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
    :class="[classes, { 'ui-button--disabled': (disabled && !loading) || ariaDisabled() }]"
    :disabled="disabled"
    :aria-busy="busy || undefined"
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
$idle: ':not(:disabled, .ui-button--disabled, [aria-busy="true"])';
$pressed: ".ui-button:is([aria-pressed='true'], .rt-on)";

#{$root-where} {
  .ui-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--k-space-8);
    border: var(--k-line) solid transparent;
    border-radius: var(--k-radius-md);
    font-weight: var(--k-weight-medium);
    line-height: 1;
    text-decoration: none;
    transition:
      background-color var(--k-duration) var(--k-ease),
      border-color var(--k-duration) var(--k-ease),
      color var(--k-duration) var(--k-ease);

    &--sm {
      min-block-size: var(--ui-control-h, var(--k-h-control-sm));
      padding: var(--k-space-2) var(--k-space-8);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &--md {
      min-block-size: var(--k-h-control);
      padding: var(--k-space-4) var(--k-space-10);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &--lg {
      padding: var(--k-space-8) var(--k-space-16);
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
    }

    > .ui-button__label:has(> .ui-icon) {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
    }

    > .ui-button__label:has(> .ui-button__hideable) {
      display: contents;
    }

    &:not(:has(.ui-button__label)) {
      padding-inline: 0;
      min-inline-size: var(--k-h-control);
    }
    &--sm:not(:has(.ui-button__label)) {
      min-inline-size: var(--ui-control-h, var(--k-h-control-sm));
    }

    &--wrap {
      max-inline-size: 100%;
      line-height: var(--k-leading-md);
      text-align: start;
      white-space: normal;
      overflow-wrap: anywhere;
    }

    &--primary {
      border-color: var(--k-accent);
      background: var(--k-accent);
      color: var(--k-on-accent);

      @include mixins.hover {
        &#{$idle} {
          border-color: var(--k-accent-hover);
          background: var(--k-accent-hover);
        }
      }
      &:active#{$idle} {
        border-color: var(--k-accent-active);
        background: var(--k-accent-active);
      }
    }
    &--secondary {
      border-color: var(--k-border-strong);
      background: var(--k-bg-surface);
      color: var(--k-text);

      @include mixins.hover {
        &#{$idle} {
          background: var(--k-bg-subtle);
        }
      }
      &:active#{$idle} {
        border-color: var(--k-text-muted);
        background: var(--k-bg-active);
      }
    }
    &--ghost {
      background: transparent;
      color: var(--k-text);

      @include mixins.hover {
        &#{$idle} {
          background: var(--ui-button-hover, var(--k-bg-subtle));
        }
      }
      &:active#{$idle} {
        background: var(--k-bg-active);
      }
    }
    &--quiet {
      padding-inline: var(--k-space-4);
      background: transparent;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      font-weight: var(--k-weight-regular);
      font-variant-numeric: tabular-nums;
      line-height: var(--k-leading-sm);

      @include mixins.hover {
        &#{$idle} {
          background: var(--ui-button-hover, var(--k-bg-subtle));
          color: var(--k-text);
        }
      }
      &:active#{$idle} {
        background: var(--k-bg-active);
        color: var(--k-text);
      }
    }
    &--danger {
      border-color: var(--k-border-strong);
      background: var(--k-bg-surface);
      color: var(--k-danger-text);

      @include mixins.hover {
        &#{$idle} {
          background: var(--k-danger-tint);
        }
      }
      &:active#{$idle} {
        border-color: var(--k-text-muted);
        background: var(--k-danger-tint-active);
      }
    }
    &--danger-primary {
      border-color: var(--k-danger);
      background: var(--k-danger);
      color: var(--k-on-danger);

      @include mixins.hover {
        &#{$idle} {
          border-color: var(--k-danger-hover);
          background: var(--k-danger-hover);
        }
      }
      &:active#{$idle} {
        border-color: var(--k-danger-active);
        background: var(--k-danger-active);
      }
    }
    &--danger-ghost {
      background: transparent;
      color: var(--k-danger-text);

      @include mixins.hover {
        &#{$idle} {
          background: var(--k-danger-tint);
        }
      }
      &:active#{$idle} {
        background: var(--k-danger-tint-active);
      }
    }

    &#{$disabled} {
      border-color: var(--k-disabled-border);
      background: var(--k-disabled-bg);
      color: var(--k-disabled-text);
      cursor: not-allowed;
    }
    &--ghost#{$disabled},
    &--quiet#{$disabled},
    &--danger-ghost#{$disabled} {
      border-color: transparent;
      background: transparent;
      color: var(--k-disabled-text);
    }
  }

  .ui-button__icon {
    flex: none;
    inline-size: var(--k-icon-md);
    block-size: var(--k-icon-md);
  }
  .ui-button--sm .ui-button__icon {
    inline-size: var(--k-icon-sm);
    block-size: var(--k-icon-sm);
  }
  .ui-button--icon-md .ui-button__icon {
    inline-size: 18px;
    block-size: 18px;
  }

  :is(.ui-button, .ui-button--icon, .ui-button--bare)[aria-busy='true'] {
    cursor: progress;
  }

  .ui-button:is(.ui-button--primary, .ui-button--danger-primary):focus-visible {
    box-shadow: 0 0 0 var(--k-focus-offset) var(--k-bg-surface);
  }

  .ui-button:is(.ui-button--primary, .ui-button--danger-primary).ui-button--loading:focus-visible {
    outline-offset: calc(-1 * var(--k-focus-width));
    box-shadow: inset 0 0 0 calc(var(--k-focus-width) + var(--k-line)) var(--k-bg-surface);
  }
}

#{$root} .ui-button .ui-button__spinner {
  inline-size: var(--k-icon-md);
  block-size: var(--k-icon-md);
}
#{$root} .ui-button--sm .ui-button__spinner {
  inline-size: var(--k-icon-sm);
  block-size: var(--k-icon-sm);
}

#{$root} :where(.ui-button--icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: var(--k-h-control-sm);
  min-block-size: var(--k-h-control-sm);
  padding: 0;
  border: 0;
  border-radius: var(--k-radius-md);
  background: transparent;
  color: var(--k-text-secondary);
  font: inherit;
  text-decoration: none;
  cursor: pointer;
  transition:
    background-color var(--k-duration) var(--k-ease),
    color var(--k-duration) var(--k-ease);
}
#{$root} :where(.ui-button--icon-xs) {
  min-inline-size: var(--k-h-target-min);
  min-block-size: var(--k-h-target-min);
}
#{$root} :where(.ui-button--icon-sm) {
  min-inline-size: var(--k-h-control-sm);
  min-block-size: var(--k-h-control-sm);
}
#{$root} :where(.ui-button--icon-md) {
  min-inline-size: var(--k-h-control);
  min-block-size: var(--k-h-control);
}
#{$root} :where(.ui-button--icon-lg) {
  min-inline-size: calc(var(--k-h-control) + var(--k-space-8));
  min-block-size: calc(var(--k-h-control) + var(--k-space-8));
}
#{$root} :where(.ui-button--icon[aria-haspopup][aria-expanded='true']) {
  background: var(--ui-button-hover, var(--k-bg-subtle));
  color: var(--k-text);
}
#{$root} :where(.ui-button--icon[aria-pressed='true']),
#{$root} #{$pressed}#{$idle} {
  background: var(--k-accent-tint);
  box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-accent);
  color: var(--k-accent);
}
#{$root} #{$pressed}#{$idle} {
  border-color: var(--k-accent);
  box-shadow: inset 0 0 0 calc(var(--k-line-strong) - var(--k-line)) var(--k-accent);
  font-weight: var(--k-weight-semibold);
}
@media (hover: hover) {
  #{$root} :where(.ui-button--icon:hover:not(:disabled, .ui-button--disabled, [aria-busy='true'])) {
    background: var(--ui-button-hover, var(--k-bg-subtle));
    color: var(--k-text);
  }
  #{$root} :where(.ui-button--icon[aria-pressed='true']:hover:not(:disabled, .ui-button--disabled, [aria-busy='true'])),
  #{$root} #{$pressed}:hover#{$idle} {
    background: var(--k-accent-tint-hover);
    color: var(--k-accent);
  }
}
#{$root} :where(.ui-button--icon:active:not(:disabled, .ui-button--disabled, [aria-busy='true'])) {
  background: var(--k-bg-active);
  color: var(--k-text);
}
#{$root} :where(.ui-button--icon[aria-pressed='true']:active:not(:disabled, .ui-button--disabled, [aria-busy='true'])),
#{$root} #{$pressed}:active#{$idle} {
  background: var(--k-accent-tint-active);
  color: var(--k-accent);
}
#{$root} :where(.ui-button--icon:is(.ui-button--disabled, :disabled:not([aria-busy='true']))) {
  background: transparent;
  box-shadow: none;
  color: var(--k-disabled-text);
  cursor: not-allowed;
}

#{$root} .ui-button--icon.ui-button--icon-danger {
  &:not(:disabled, .ui-button--disabled, [aria-busy='true']) {
    color: var(--k-danger-text);

    @include mixins.hover {
      background: var(--k-danger-tint);
      color: var(--k-danger-text);
    }
    &:active {
      background: var(--k-danger-tint-active);
    }
  }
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

#{$root} :where(.ui-button--bare, .ui-button--icon).ui-button--loading {
  color: var(--k-disabled-text);
}
#{$root} :where(.ui-button--bare, .ui-button--icon).ui-button--loading > :where(:not(.ui-button__spinner)) {
  opacity: 0.6;
}
#{$root} :where(.ui-button--bare, .ui-button--icon).ui-button--loading .ui-button__spinner {
  color: var(--k-text-secondary);
}

#{$root-where} .ui-button--bare {
  @include mixins.focus-ring;
}
#{$root-where} .ui-button--icon:focus-visible {
  outline: var(--k-focus-width) solid var(--k-focus-ring);
  outline-offset: var(--k-focus-offset);
}

#{$root} :is(td, th, [role='cell'], [role='gridcell'], [role='row']) :where(.ui-button--icon) {
  @include mixins.focus-ring;
}
</style>
