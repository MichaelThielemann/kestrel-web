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
import { RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'

const { t, lang } = useT()
const { logout, username } = useAuth()
const { theme, toggle: toggleTheme } = useTheme()
const { collections } = useCollections()
const { target: portalTarget } = useAdminPortal()
const capabilities = useCapabilities()
const collapsed = inject(RAIL_COLLAPSED, ref(false))
const triggerRef = ref<ComponentPublicInstance | null>(null)
const triggerElement = computed(() => {
  const el: unknown = triggerRef.value?.$el
  return el instanceof HTMLElement ? el : undefined
})

const displayName = computed(() => username.value || t('account.name'))
const triggerName = ref<HTMLElement | null>(null)
const headName = ref<HTMLElement | null>(null)
const triggerTruncated = useTruncated(triggerName, () => displayName.value)
const headTruncated = useTruncated(headName, () => displayName.value)
const initials = computed(() => avatarInitials(username.value))
const accountCollections = computed(() => collections.value.filter((c) => c.mode === 'single' && c.nav !== false && c.placement === 'account' && capabilities.hasVerb(c.name, 'get')))

const changePasswordOpen = ref(false)

function selectLang(value: unknown) { lang.value = boundaryCast<string>(value, 'dom') }
function signOut() { void logout() }

defineExpose({ lang, selectLang, signOut, theme, toggleTheme })
</script>

<template>
  <DropdownMenuRoot>
    <KestrelAdminRailTip :label="t('account.railTip', { name: displayName })" :force="triggerTruncated">
      <DropdownMenuTrigger as-child>
        <KestrelUiButton ref="triggerRef" variant="bare" class="rail__item rail-account__trigger">
          <span class="rail-account__avatar" aria-hidden="true">{{ initials }}</span>
          <span ref="triggerName" class="rail-account__name rail__label">{{ displayName }}</span>
          <span class="rail-account__sr">{{ t('account.label') }}</span>
          <KestrelUiIcon name="chevrons-up-down" class="rail-account__caret" :size="16" />
        </KestrelUiButton>
      </DropdownMenuTrigger>
    </KestrelAdminRailTip>

    <DropdownMenuPortal :to="portalTarget">
      <DropdownMenuContent
        class="rail-account__menu"
        :class="{ 'rail-account__menu--beside': collapsed }"
        :reference="triggerElement"
        :side="collapsed ? 'right' : 'top'"
        :align="collapsed ? 'end' : 'start'"
        :side-offset="6"
        :collision-padding="8"
      >
        <DropdownMenuLabel class="rail-account__head">
          <span class="rail-account__avatar rail-account__avatar--sm" aria-hidden="true">{{ initials }}</span>
          <KestrelUiTooltip side="top" :disabled="!headTruncated">
            <span ref="headName" class="rail-account__head-name">{{ displayName }}</span>
            <template #content>{{ displayName }}</template>
          </KestrelUiTooltip>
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
    padding-inline: var(--k-space-6);
    margin-top: var(--k-space-2);

    &[aria-expanded='true'] {
      background: var(--k-bg-active);
      color: var(--k-text);
    }
  }

  .rail-account__avatar {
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
    font-weight: var(--k-weight-bold);
    letter-spacing: 0.02em;

    &--sm {
      width: 24px;
      height: 24px;
    }
  }

  .rail-account__sr {
    @include mixins.sr-only;
  }
  .rail-account__name {
    color: var(--k-text);
  }
  .rail-account__caret {
    margin-left: auto;
    flex: 0 0 auto;
    color: var(--k-text-secondary);
  }

  .rail-account__menu {
    box-sizing: border-box;
    width: var(--reka-dropdown-menu-trigger-width);
    max-width: calc(100vw - 2 * var(--k-space-8));
    background: var(--k-bg-surface);
    border: 1px solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    box-shadow: var(--k-shadow-popover);
    padding: var(--k-space-4);
    z-index: var(--k-z-popover);

    &--beside {
      width: var(--k-w-rail);
    }
  }

  .rail-account__head {
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    padding: var(--k-space-6) var(--k-space-8);
  }
  .rail-account__head-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-semibold);
  }

  .rail-account__group-label {
    padding: var(--k-space-4) var(--k-space-8);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-semibold);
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

  .rail-account__check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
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
</style>
