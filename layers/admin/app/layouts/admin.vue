<script setup lang="ts">

import '#kestrel-admin/assets/scss/main.scss'
import { isNavItemActive } from '#kestrel-admin/utils/nav-active'
import { useAdminBodyClass } from '#kestrel-admin/composables/useAdminBodyClass'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useBootStatus } from '#kestrel-admin/composables/useBootStatus'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useRailCollapsed } from '#kestrel-admin/composables/useRailCollapsed'
import { useRailOverlay } from '#kestrel-admin/composables/useRailOverlay'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useSystemTabs } from '#kestrel-admin/composables/useSystemTabs'
import { useT } from '#kestrel-admin/composables/useT'
import { useTheme } from '#kestrel-admin/composables/useTheme'

useAdminBodyClass()
const { authenticated } = useAuth()
const capabilities = useCapabilities()
const { hasAccess: hasSystemAccess } = useSystemTabs()
const { collapsed: cookieCollapsed, toggle: toggleCookieCollapsed } = useRailCollapsed()
const isPhone = useIsPhone()
const { theme } = useTheme()
const { t, lang } = useT()
const route = useRoute()
const routePath = computed(() => route.path)
const framed = computed(() => authenticated.value && !route.path.startsWith('/admin/login'))
const { railOpen, railCollapsed, toggleRail, closeRailOverlay } = useRailOverlay({
  isPhone,
  routePath,
  collapsed: cookieCollapsed,
  toggleCollapsed: toggleCookieCollapsed,
})
const { failed: bootFailed, error: bootError } = useBootStatus()
const { error: schemaError, forbidden: schemaForbidden } = useSchema()
const noRole = computed(() => authenticated.value && schemaForbidden.value)
const schemaFailed = computed(() => authenticated.value && schemaError.value !== null)
const failed = computed(() => bootFailed.value || schemaFailed.value)
const failure = computed(() => (schemaFailed.value ? schemaError.value : bootError.value))

useHead(() => ({
  title: 'Kestrel',
  titleTemplate: (title) => (title && title !== 'Kestrel' ? `${title} · Kestrel` : 'Kestrel'),
  htmlAttrs: { lang: lang.value, 'data-theme': theme.value, style: 'font-size: initial' },
}))
</script>

<template>
  <KestrelUiPortalHost />
  <KestrelReauthDialog v-if="authenticated" />
  <KestrelBootFailure v-if="failed" :error="failure" />
  <KestrelNoRole v-else-if="noRole" />
  <div v-else class="admin" :class="{ 'admin--rail-collapsed': railCollapsed, 'admin--rail-open': isPhone && railOpen }" :data-theme="theme">
    <div v-if="isPhone && railOpen" class="admin__scrim" aria-hidden="true" @click="closeRailOverlay" />
    <aside v-if="framed" id="admin-rail" class="admin__rail">
      <div class="rail__head">
        <NuxtLink to="/admin" class="rail__brand">
          <KestrelUiBrand />
          <span class="rail__brand-word rail__label">kestrel</span>
        </NuxtLink>
        <KestrelUiButton
          variant="icon"
          class="rail__toggle"
          :aria-label="railCollapsed ? t('a11y.expandSidebar') : t('a11y.collapseSidebar')"
          :aria-expanded="isPhone ? railOpen : undefined"
          :aria-controls="isPhone ? 'admin-rail' : undefined"
          @click="toggleRail"
        >
          <KestrelUiIcon :name="railCollapsed ? 'panel-left-open' : 'panel-left-close'" size="1.25rem" />
        </KestrelUiButton>
      </div>

      <div class="rail__nav">
        <NuxtLink
          to="/admin"
          class="rail__item rail__item--dashboard"
          :title="railCollapsed ? t('nav.dashboard') : undefined"
        >
          <KestrelUiIcon name="home" class="rail__icon" size="1.25rem" />
          <span class="rail__label">{{ t('nav.dashboard') }}</span>
        </NuxtLink>

        <KestrelAdminNav />
      </div>

      <div class="rail__foot">
        <KestrelAdminAccount />
        <NuxtLink
          v-if="capabilities.has('insightsManifest')"
          to="/admin/insights"
          class="rail__item"
          :aria-current="isNavItemActive(route.path, '/admin/insights') ? 'page' : undefined"
          :title="railCollapsed ? t('nav.insights') : undefined"
        >
          <KestrelUiIcon name="activity" class="rail__icon" size="1.25rem" />
          <span class="rail__label">{{ t('nav.insights') }}</span>
        </NuxtLink>
        <KestrelAdminSystemLink v-if="hasSystemAccess" :collapsed="railCollapsed" />
      </div>
    </aside>

    <main class="admin__main" tabindex="-1" :inert="isPhone && railOpen"><slot /></main>
    <KestrelUiToasts />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

$bp-phone: 640px;

@mixin rail-narrow {
  .rail__label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  .rail__head,
  .rail__nav,
  .rail__foot {
    padding: var(--k-space-6);
  }
  .rail__head {
    flex-direction: column;
    align-items: center;
    gap: var(--k-space-4);
  }
  .rail__brand {
    width: 100%;
    justify-content: center;
    padding: 0;
    margin: 0;
    gap: 0;
  }
  .rail__toggle,
  .rail__item,
  .rail-account__trigger {
    width: 100%;
    aspect-ratio: 1 / 1;
    padding: 0;
    margin: 0;
    justify-content: center;
    gap: 0;
  }
  .rail__badge {
    position: absolute;
    inset-block-start: calc(var(--k-space-4) * -1);
    inset-inline-end: calc(var(--k-space-4) * -1);
    box-shadow: 0 0 0 2px var(--k-bg-surface);
  }
}

.admin {
  display: flex;
  align-items: flex-start;
}

#{$root} {
  .admin__rail {
    position: sticky;
    top: 0;
    flex: 0 0 var(--k-w-rail);
    width: var(--k-w-rail);
    height: 100svh;
    display: flex;
    flex-direction: column;
    background: var(--k-bg-surface);
    border-right: 1px solid var(--k-border);
    transition:
      flex-basis var(--k-duration) var(--k-ease),
      width var(--k-duration) var(--k-ease);
  }

  .admin__main {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    height: 100svh;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    padding: var(--k-space-6);

    &:focus { outline: none; }
  }

  .admin__main > * {
    flex: 1 1 auto;
    min-height: 0;
  }
}

.admin.admin--rail-collapsed .admin__rail {
  flex-basis: var(--k-w-rail-collapsed);
  width: var(--k-w-rail-collapsed);
}

#{$root} {
  .rail {
    &__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-6);
      padding: var(--k-space-4);
    }

    &__brand {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-8);
      min-width: 0;
      padding: var(--k-space-6) var(--k-space-8);
      color: var(--k-text);
      text-decoration: none;
      font-weight: var(--k-weight-bold);
      border-radius: var(--k-radius-sm);

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
    }

    &__toggle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      padding: var(--k-space-4);
      border: 0;
      border-radius: var(--k-radius-sm);
      background: transparent;
      color: var(--k-text-secondary);
      cursor: pointer;

      &:hover {
        background: var(--k-bg-subtle);
        color: var(--k-text);
      }
      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
    }

    &__nav {
      flex: 1 1 auto;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      padding: var(--k-space-4);
    }

    &__item {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      width: 100%;
      padding: var(--k-space-6) var(--k-space-8);
      border: 0;
      border-radius: var(--k-radius-md);
      background: transparent;
      color: var(--k-text);
      font: inherit;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      text-align: left;
      text-decoration: none;
      cursor: pointer;

      &:hover {
        background: var(--k-bg-subtle);
      }
      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }

      &[aria-current='page'] {
        position: relative;
        background: var(--k-accent-tint);
        color: var(--k-text);
        font-weight: var(--k-weight-semibold);

        &::before {
          content: '';
          position: absolute;
          inset-inline-start: 0;
          inset-block-start: 50%;
          inline-size: 4px;
          block-size: 24px;
          border-radius: var(--k-radius-full);
          background: var(--k-accent);
          transform: translateY(-50%);
        }
      }
    }

    &__item[aria-current='page'] .rail__icon {
      color: var(--k-accent);
    }

    &__icon {
      flex-shrink: 0;
    }

    &__label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &__foot {
      padding: var(--k-space-4);
      border-top: 1px solid var(--k-border);
    }
  }
}

.admin.admin--rail-collapsed {
  @include rail-narrow;
}

@media (max-width: $bp-phone) {
  #{$root} .admin__scrim {
    position: fixed;
    inset: 0;
    z-index: calc(var(--k-z-overlay) - 1);
    background: var(--k-overlay);
  }

  .admin:not(.admin--rail-open) .admin__rail {
    flex-basis: var(--k-w-rail-collapsed);
    width: var(--k-w-rail-collapsed);
  }

  .admin:not(.admin--rail-open) {
    @include rail-narrow;
  }

  .admin.admin--rail-open .admin__rail {
    position: fixed;
    inset-block: 0;
    inset-inline-start: 0;
    z-index: var(--k-z-overlay);
    box-shadow: var(--k-shadow-popover);
  }
}
</style>
