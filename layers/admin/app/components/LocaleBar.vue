<script setup lang="ts">
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'
import { useViewOnly } from '#kestrel-admin/composables/useViewOnly'
import { recordAddress } from '../utils/editor-form-context'

const props = defineProps<{
  collection: string
  id: string
  mode: 'single' | 'multi'
  current: string

  stored?: Record<string, boolean>
  stale?: Record<string, boolean>
  disabled?: boolean
}>()

const { locales } = useContentLocales()
const { t } = useT()
const viewOnly = useViewOnly()
const locked = computed(() => props.disabled === true && !viewOnly.value)

const linkTo = (loc: string): string => recordAddress(props.collection, props.id, props.mode, loc)
const translated = (loc: string): boolean => {
  if (props.mode === 'single') return true
  return props.id === 'new' ? loc === props.current : props.stored?.[loc] !== false
}
const stale = (loc: string): boolean => props.mode === 'multi' && props.stale?.[loc] === true
const up = (s: string) => s.toUpperCase()
</script>

<template>
  <div class="locale-bar" role="group" :aria-label="t('localeBar.groupLabel')">
    <template v-for="loc in locales" :key="loc">
      <span
        v-if="loc === current"
        class="locale-bar__item locale-bar__item--active"
        :class="{ 'locale-bar__item--missing': !translated(loc), 'locale-bar__item--stale': stale(loc) }"
        aria-current="true"
        ><KestrelUiIcon name="check" :size="14" />{{ up(loc)
        }}<template v-if="stale(loc)"
          ><KestrelUiIcon name="triangle-alert" :size="14" class="locale-bar__stale" /><span
            class="locale-bar__stale-text"
            >{{ t('localeBar.stale', { loc: up(loc) }) }}</span
          ></template
        ></span
      >

      <span
        v-else-if="locked"
        class="locale-bar__item locale-bar__btn locale-bar__btn--locked"
        :class="{ 'locale-bar__btn--add': !translated(loc) }"
        role="link"
        aria-disabled="true"
        :aria-label="up(loc)"
        >{{ up(loc)
        }}<template v-if="translated(loc)"
          ><KestrelUiIcon v-if="stale(loc)" name="triangle-alert" :size="14" /><KestrelUiIcon
            name="pencil"
            :size="14" /></template
        ><KestrelUiIcon v-else name="plus" :size="14"
      /></span>

      <KestrelUiTooltip v-else-if="translated(loc) && stale(loc)" side="bottom">
        <NuxtLink
          class="locale-bar__item locale-bar__btn locale-bar__btn--stale"
          :to="linkTo(loc)"
          :aria-label="t(viewOnly ? 'localeBar.showLocaleStale' : 'localeBar.editLocaleStale', { loc: up(loc) })"
          >{{ up(loc) }}<KestrelUiIcon name="triangle-alert" :size="14" class="locale-bar__stale" /><KestrelUiIcon
            v-if="!viewOnly"
            name="pencil"
            :size="14"
        /></NuxtLink>
        <template #content>{{ t('localeBar.stale', { loc: up(loc) }) }}</template>
      </KestrelUiTooltip>

      <NuxtLink
        v-else-if="translated(loc)"
        class="locale-bar__item locale-bar__btn"
        :to="linkTo(loc)"
        :aria-label="t(viewOnly ? 'localeBar.showLocale' : 'localeBar.editLocale', { loc: up(loc) })"
        >{{ up(loc) }}<KestrelUiIcon v-if="!viewOnly" name="pencil" :size="14"
      /></NuxtLink>

      <KestrelUiTooltip v-else-if="viewOnly" side="bottom">
        <span
          class="locale-bar__item locale-bar__btn locale-bar__btn--unavailable"
          role="link"
          aria-disabled="true"
          tabindex="0"
          :aria-label="`${up(loc)}, ${t('localeBar.notTranslated')}`"
          >{{ up(loc) }}</span
        >
        <template #content>{{ t('localeBar.notTranslated') }}</template>
      </KestrelUiTooltip>

      <KestrelUiTooltip v-else side="bottom">
        <NuxtLink
          class="locale-bar__item locale-bar__btn locale-bar__btn--add"
          :to="linkTo(loc)"
          :aria-label="t('localeBar.createTranslation', { loc: up(loc) })"
          >{{ up(loc) }}<KestrelUiIcon name="plus" :size="14"
        /></NuxtLink>
        <template #content>{{ t('localeBar.createTranslation', { loc: up(loc) }) }}</template>
      </KestrelUiTooltip>
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .locale-bar {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);

    &__item {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);

      &--active {
        padding: var(--k-space-4) var(--k-space-6);
        border-radius: var(--k-radius-md);
        background: var(--k-accent-tint);
        border: 1px solid var(--k-accent);
        box-shadow: inset 0 0 0 1px var(--k-accent);
        color: var(--k-accent);
        font-weight: var(--k-weight-semibold);
      }

      &--missing {
        border-style: dashed;
        box-shadow: none;
      }

      &--stale {
        border-color: var(--k-warning-icon);
        box-shadow: inset 0 0 0 1px var(--k-warning-icon);
      }
    }
    &__stale {
      flex: 0 0 auto;
      color: var(--k-warning-icon);
    }
    &__stale-text {
      @include mixins.sr-only;
    }
    &__btn--stale {
      border-color: var(--k-warning-icon);
    }
    &__btn {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
      padding: var(--k-space-4) var(--k-space-6);
      border: 1px solid var(--k-border-strong);
      border-radius: var(--k-radius-md);
      background: transparent;
      color: var(--k-text-secondary);
      text-decoration: none;
      cursor: pointer;

      @include mixins.hover {
        border-color: var(--k-text-secondary);
        color: var(--k-text);
      }
      &--unavailable {
        border-style: dashed;
        cursor: default;

        @include mixins.hover {
          border-color: var(--k-border);
          color: var(--k-text-secondary);
        }
      }
      &--add {
        border-style: dashed;
      }
      &--locked {
        border-color: var(--k-disabled-border);
        background: var(--k-disabled-bg);
        color: var(--k-disabled-text);
        cursor: not-allowed;

        @include mixins.hover {
          border-color: var(--k-disabled-border);
          color: var(--k-disabled-text);
        }
      }
    }
  }
}
</style>
