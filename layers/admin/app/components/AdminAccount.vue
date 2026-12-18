<script setup lang="ts">
import {
  DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuItemIndicator, DropdownMenuItem,
} from 'reka-ui'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { langLabel } from '#kestrel-admin/i18n/lang'
import { boundaryCast } from '#kestrel/cast'
import { ADMIN_LANGS, useT } from '#kestrel-admin/composables/useT'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useTheme } from '#kestrel-admin/composables/useTheme'

const { t, lang } = useT()
const { logout, username } = useAuth()
const { theme, toggle: toggleTheme } = useTheme()
const { collections } = useCollections()
const { target: portalTarget } = useAdminPortal()
const capabilities = useCapabilities()

const displayName = computed(() => username.value || t('account.name'))
const initials = computed(() => (username.value.slice(0, 2).toUpperCase() || 'AD'))
const accountCollections = computed(() => collections.value.filter((c) => c.mode === 'single' && c.nav !== false && c.placement === 'account' && capabilities.hasVerb(c.name, 'get')))

const changePasswordOpen = ref(false)

function selectLang(value: unknown) { lang.value = boundaryCast<string>(value, 'dom') }
function signOut() { void logout() }

defineExpose({ lang, selectLang, signOut, theme, toggleTheme })
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <KestrelUiButton variant="bare" class="rail-account__trigger" :title="t('account.label')">
        <span class="rail-account__avatar" aria-hidden="true">{{ initials }}</span>
        <span class="rail-account__name rail__label">{{ displayName }}</span>
        <span class="rail-account__sr">{{ t('account.label') }}</span>
        <KestrelUiIcon name="chevron-down" class="rail-account__caret" size="1rem" />
      </KestrelUiButton>
    </DropdownMenuTrigger>

    <DropdownMenuPortal :to="portalTarget">
      <DropdownMenuContent
        class="rail-account__menu"
        side="top"
        align="start"
        :side-offset="6"
        :collision-padding="8"
      >
        <DropdownMenuLabel class="rail-account__head">
          <span class="rail-account__avatar rail-account__avatar--sm" aria-hidden="true">{{ initials }}</span>
          <span class="rail-account__head-name">{{ displayName }}</span>
        </DropdownMenuLabel>

        <DropdownMenuSeparator class="rail-account__sep" />

        <DropdownMenuLabel class="rail-account__group-label">{{ t('lang.label') }}</DropdownMenuLabel>
        <DropdownMenuRadioGroup :model-value="lang" @update:model-value="selectLang">
          <DropdownMenuRadioItem
            v-for="l in ADMIN_LANGS"
            :key="l"
            :value="l"
            class="rail-account__item"
          >
            <span class="rail-account__check">
              <DropdownMenuItemIndicator>
                <KestrelUiIcon name="check" size="1rem" />
              </DropdownMenuItemIndicator>
            </span>
            <span :lang="l">{{ langLabel(l) }}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator class="rail-account__sep" />

        <DropdownMenuItem class="rail-account__item" :aria-label="theme === 'dark' ? t('a11y.toLight') : t('a11y.toDark')" @select.prevent="toggleTheme">
          <KestrelUiIcon :name="theme === 'dark' ? 'sun' : 'moon'" size="1rem" class="rail-account__item-icon" />
          <span>{{ theme === 'dark' ? t('theme.light') : t('theme.dark') }}</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator class="rail-account__sep" />

        <DropdownMenuItem v-if="capabilities.has('changePassword')" class="rail-account__item" @select="changePasswordOpen = true">
          <KestrelUiIcon name="lock" size="1rem" class="rail-account__item-icon" />
          <span>{{ t('account.password.menu') }}</span>
        </DropdownMenuItem>

        <template v-if="accountCollections.length">
          <DropdownMenuSeparator v-if="capabilities.has('changePassword')" class="rail-account__sep" />
          <DropdownMenuLabel class="rail-account__group-label">{{ t('account.collections') }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="c in accountCollections"
            :key="c.name"
            class="rail-account__item"
            @select="navigateTo(`/admin/${c.name}`)"
          >
            <KestrelUiIcon :name="c.icon ?? 'file-text'" size="1rem" class="rail-account__item-icon" />
            <span>{{ resolveLocalized(c.label?.singular, lang) ?? c.name }}</span>
          </DropdownMenuItem>
        </template>

        <DropdownMenuItem class="rail-account__item rail-account__item--danger" @select="signOut">
          <KestrelUiIcon name="log-out" size="1rem" class="rail-account__item-icon" />
          <span>{{ t('nav.signOut') }}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>

  <KestrelChangePasswordDialog v-model:open="changePasswordOpen" />
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .rail-account__trigger {
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    width: 100%;
    padding: var(--k-space-6) var(--k-space-8);
    margin-bottom: var(--k-space-4);
    border: 0;
    border-radius: var(--k-radius-md);
    background: transparent;
    color: var(--k-text);
    font: inherit;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--k-bg-subtle);
    }
    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
    &[data-state='open'] {
      background: var(--k-accent-tint);
    }
  }

  .rail-account__avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--k-radius-full);
    border: 1px solid var(--k-border-strong);
    background: var(--k-bg-subtle);
    color: var(--k-text);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-bold);
    letter-spacing: 0.02em;

    &--sm {
      width: 1.5rem;
      height: 1.5rem;
    }
  }

  .rail-account__sr {
    @include mixins.sr-only;
  }
  .rail-account__name {
    font-weight: var(--k-weight-medium);
  }
  .rail-account__caret {
    margin-left: auto;
    flex: 0 0 auto;
    color: var(--k-text-secondary);
  }

  .rail-account__menu {
    min-width: 13rem;
    background: var(--k-bg-surface);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);
  }

  .rail-account__head {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);
    padding: var(--k-space-6) var(--k-space-6);
  }
  .rail-account__head-name {
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-medium);
  }

  .rail-account__group-label {
    padding: var(--k-space-4) var(--k-space-6);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    color: var(--k-text-secondary);
  }

  .rail-account__sep {
    height: 1px;
    margin: var(--k-space-4) calc(var(--k-space-4) * -1);
    background: var(--k-border);
  }

  .rail-account__item {
    display: flex;
    align-items: center;
    gap: var(--k-space-6);
    width: 100%;
    padding: var(--k-space-4) var(--k-space-6);
    border-radius: var(--k-radius-sm);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    color: var(--k-text);
    cursor: pointer;
    user-select: none;

    @include mixins.focus-ring;
    &[data-highlighted] {
      background: var(--k-bg-subtle);
    }
    &--danger {
      color: var(--k-danger-text);
    }
  }

  .rail-account__check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1rem;
    flex-shrink: 0;
    color: var(--k-accent);
  }
  .rail-account__item-icon {
    flex-shrink: 0;
  }
}

.admin.admin--rail-collapsed .rail-account__caret {
  display: none;
}

.admin.admin--rail-collapsed .rail-account__trigger {
  justify-content: center;
  gap: 0;
}
</style>
