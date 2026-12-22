<script setup lang="ts">
import {
  DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuItemIndicator, DropdownMenuItem,
} from 'reka-ui'
import type { ComponentPublicInstance } from 'vue'
import { avatarInitials } from '#kestrel-admin/utils/avatar-initials'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { langLabel } from '#kestrel-admin/i18n/lang'
import { boundaryCast } from '#kestrel/cast'
import { ADMIN_LANGS, useT } from '#kestrel-admin/composables/useT'
import { useAdminPortal } from '#kestrel-admin/composables/useAdminPortal'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useTheme } from '#kestrel-admin/composables/useTheme'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

const { t, lang } = useT()
const { logout, username } = useAuth()
const { theme, toggle: toggleTheme } = useTheme()
const { collections } = useCollections()
const { target: portalTarget } = useAdminPortal()
const capabilities = useCapabilities()
const triggerRef = ref<ComponentPublicInstance | null>(null)
const triggerElement = computed(() => {
  const el: unknown = triggerRef.value?.$el
  return el instanceof HTMLElement ? el : undefined
})

const displayName = computed(() => username.value || t('account.name'))
const headName = ref<HTMLElement | null>(null)
const headTruncated = useTruncated(headName, () => displayName.value)
const initials = computed(() => avatarInitials(username.value))
const accountCollections = computed(() => collections.value.filter((c) => c.mode === 'single' && c.nav !== false && c.placement === 'account' && capabilities.hasVerb(c.name, 'get')))

const changePasswordOpen = ref(false)
const sessionsOpen = ref(false)

function selectLang(value: unknown) { lang.value = boundaryCast<string>(value, 'dom') }
function signOut() { void logout() }

defineExpose({ lang, selectLang, signOut, theme, toggleTheme })
</script>

<template>
  <DropdownMenuRoot>
    <KestrelUiTooltip side="bottom">
      <DropdownMenuTrigger as-child>
        <KestrelUiButton ref="triggerRef" variant="bare" class="admin-account__trigger">
          <span class="admin-account__avatar" aria-hidden="true">{{ initials }}</span>
          <span class="admin-account__sr">{{ t('account.triggerLabel', { name: displayName }) }}</span>
        </KestrelUiButton>
      </DropdownMenuTrigger>
      <template #content>{{ t('account.triggerLabel', { name: displayName }) }}</template>
    </KestrelUiTooltip>

    <DropdownMenuPortal :to="portalTarget">
      <DropdownMenuContent
        class="admin-account__menu"
        :reference="triggerElement"
        side="bottom"
        align="end"
        :side-offset="6"
        :collision-padding="8"
      >
        <DropdownMenuLabel class="admin-account__head">
          <span class="admin-account__avatar admin-account__avatar--sm" aria-hidden="true">{{ initials }}</span>
          <KestrelUiTooltip side="top" :disabled="!headTruncated">
            <span ref="headName" class="admin-account__head-name">{{ displayName }}</span>
            <template #content>{{ t('account.triggerLabel', { name: displayName }) }}</template>
          </KestrelUiTooltip>
        </DropdownMenuLabel>

        <DropdownMenuSeparator class="admin-account__sep" />

        <DropdownMenuLabel class="admin-account__group-label">{{ t('lang.label') }}</DropdownMenuLabel>
        <DropdownMenuRadioGroup :model-value="lang" @update:model-value="selectLang">
          <DropdownMenuRadioItem
            v-for="l in ADMIN_LANGS"
            :key="l"
            :value="l"
            class="admin-account__item"
          >
            <span class="admin-account__check">
              <DropdownMenuItemIndicator>
                <KestrelUiIcon name="check" size="1rem" />
              </DropdownMenuItemIndicator>
            </span>
            <span :lang="l">{{ langLabel(l) }}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>

        <DropdownMenuSeparator class="admin-account__sep" />

        <DropdownMenuItem class="admin-account__item" :aria-label="theme === 'dark' ? t('a11y.toLight') : t('a11y.toDark')" @select.prevent="toggleTheme">
          <KestrelUiIcon :name="theme === 'dark' ? 'sun' : 'moon'" size="1rem" class="admin-account__item-icon" />
          <span>{{ theme === 'dark' ? t('theme.light') : t('theme.dark') }}</span>
        </DropdownMenuItem>

        <DropdownMenuSeparator class="admin-account__sep" />

        <DropdownMenuItem v-if="capabilities.has('changePassword')" class="admin-account__item" @select="changePasswordOpen = true">
          <KestrelUiIcon name="lock" size="1rem" class="admin-account__item-icon" />
          <span>{{ t('account.password.menu') }}</span>
        </DropdownMenuItem>

        <DropdownMenuItem v-if="capabilities.has('listOwnSessions')" class="admin-account__item" @select="sessionsOpen = true">
          <KestrelUiIcon name="monitor" size="1rem" class="admin-account__item-icon" />
          <span>{{ t('account.sessions.menu') }}</span>
        </DropdownMenuItem>

        <template v-if="accountCollections.length">
          <DropdownMenuSeparator v-if="capabilities.has('changePassword') || capabilities.has('listOwnSessions')" class="admin-account__sep" />
          <DropdownMenuLabel class="admin-account__group-label">{{ t('account.collections') }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="c in accountCollections"
            :key="c.name"
            class="admin-account__item"
            @select="navigateTo(`/admin/${c.name}`)"
          >
            <KestrelUiIcon :name="c.icon ?? 'file-text'" size="1rem" class="admin-account__item-icon" />
            <span>{{ resolveLocalized(c.label?.singular, lang) ?? c.name }}</span>
          </DropdownMenuItem>
        </template>

        <DropdownMenuItem class="admin-account__item admin-account__item--danger" @select="signOut">
          <KestrelUiIcon name="log-out" size="1rem" class="admin-account__item-icon" />
          <span>{{ t('nav.signOut') }}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>

  <KestrelChangePasswordDialog v-model:open="changePasswordOpen" />
  <KestrelAccountSessionsDialog v-if="capabilities.has('listOwnSessions')" v-model:open="sessionsOpen" />
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .admin-account__trigger {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 28px;
    height: 28px;
    padding: 0;
    border-radius: var(--k-radius-full);

    @include mixins.focus-ring;

    &:focus-visible {
      outline-offset: 2px;
    }

    &[aria-expanded='true'] .admin-account__avatar {
      box-shadow: 0 0 0 2px var(--k-bg-surface), 0 0 0 4px var(--k-accent);
    }
  }

  .admin-account__sr {
    @include mixins.sr-only;
  }

  .admin-account__avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border-radius: var(--k-radius-full);
    background: var(--k-accent);
    color: var(--k-on-accent);
    font-size: var(--k-text-sm);
    line-height: 1;
    font-weight: var(--k-weight-semibold);
    letter-spacing: 0.02em;

    &--sm {
      width: 24px;
      height: 24px;
    }
  }

  .admin-account__menu {
    box-sizing: border-box;
    width: 15rem;
    max-width: calc(100vw - 2 * var(--k-space-8));
    background: var(--k-bg-surface);
    border: 1px solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);
  }

  .admin-account__head {
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    padding: var(--k-space-6) var(--k-space-8);
  }
  .admin-account__head-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-semibold);
  }

  .admin-account__group-label {
    padding: var(--k-space-4) var(--k-space-8);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-semibold);
    color: var(--k-text-secondary);
  }

  .admin-account__sep {
    height: 1px;
    margin: var(--k-space-4) calc(var(--k-space-4) * -1);
    background: var(--k-border);
  }

  .admin-account__item {
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    width: 100%;
    min-height: var(--k-h-control);
    padding: 0 var(--k-space-8);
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
    &[aria-checked='true'] {
      font-weight: var(--k-weight-semibold);
    }
    &--danger {
      color: var(--k-danger-text);
    }
  }

  .admin-account__check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    flex-shrink: 0;
    color: var(--k-accent);
  }
  .admin-account__item-icon {
    flex-shrink: 0;
  }
}
</style>
