<script setup lang="ts">
import { useAccountWatch } from '#kestrel-admin/composables/useAccountWatch'
import '#kestrel-admin/assets/scss/main.scss'
import { EDITOR_RAIL_MIN_PX, RAIL_COLLAPSED } from '#kestrel-admin/utils/rail'
import { adminFaviconHref } from '#kestrel-admin/utils/admin-favicon'
import { useAccountEpoch } from '#kestrel-admin/composables/useAccountReset'
import { useAdminBodyClass } from '#kestrel-admin/composables/useAdminBodyClass'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useBootStatus } from '#kestrel-admin/composables/useBootStatus'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'
import { useRailCollapsed } from '#kestrel-admin/composables/useRailCollapsed'
import { useRailOverlay } from '#kestrel-admin/composables/useRailOverlay'
import { useRailWidth } from '#kestrel-admin/composables/useRailWidth'
import { useScrollsDown } from '#kestrel-admin/composables/useScrollsDown'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useSystemTabs } from '#kestrel-admin/composables/useSystemTabs'
import { useT } from '#kestrel-admin/composables/useT'
import { useTheme } from '#kestrel-admin/composables/useTheme'

useAdminBodyClass()
const accountEpoch = useAccountEpoch()
useAccountWatch()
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
const flush = computed(() => route.meta.flush === true)
const belowEditorRail = useMediaQuery(`(max-width: ${EDITOR_RAIL_MIN_PX - 1}px)`)
const autoCollapse = computed(() => route.meta.foldRail === true && belowEditorRail.value)
const { railOpen, railCollapsed, toggleRail, closeRailOverlay } = useRailOverlay({
  isPhone,
  routePath,
  collapsed: cookieCollapsed,
  toggleCollapsed: toggleCookieCollapsed,
  autoCollapse,
})
provide(RAIL_COLLAPSED, railCollapsed)
const { width: railWidth, limit: railLimit, setWidth: setRailWidth } = useRailWidth()
const railResizing = ref(false)
const railResizable = computed(() => !isPhone.value && !railCollapsed.value)
const railNav = ref<HTMLElement | null>(null)
const railNavScrolls = useScrollsDown(railNav)
const railStyle = computed(() =>
  railWidth.value === null ? undefined : { '--admin-rail-width': `${railWidth.value}px` },
)
const toggleLabel = computed(() => {
  if (isPhone.value) return railOpen.value ? t('a11y.menuClose') : t('a11y.menuOpen')
  return railCollapsed.value ? t('a11y.expandSidebar') : t('a11y.collapseSidebar')
})
const toggleText = computed(() => {
  if (isPhone.value) return toggleLabel.value
  return railCollapsed.value ? t('a11y.railExpand') : t('a11y.railCollapse')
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
  link: [{ rel: 'icon', type: 'image/svg+xml', href: adminFaviconHref() }],
  htmlAttrs: { lang: lang.value, 'data-theme': theme.value, style: 'font-size: initial' },
}))
</script>

<template>
  <KestrelUiPortalHost />
  <KestrelConfirmQuestionDialog />
  <KestrelReauthDialog v-if="authenticated" />
  <KestrelIdleSessionDialog v-if="authenticated" />
  <KestrelAccountChangeDialog v-if="authenticated" />
  <KestrelBootFailure v-if="failed" :error="failure" />
  <KestrelNoRole v-else-if="noRole" />
  <div
    v-else
    class="admin"
    :class="{ 'admin--rail-collapsed': railCollapsed, 'admin--rail-open': isPhone && railOpen }"
    :data-theme="theme"
  >
    <a v-if="framed" class="admin__skip" href="#admin-main">{{ t('a11y.skipToContent') }}</a>
    <div v-if="isPhone && railOpen" class="admin__scrim" aria-hidden="true" @click="closeRailOverlay" />
    <aside
      v-if="framed"
      id="admin-rail"
      class="admin__rail"
      :class="{ 'admin__rail--resizing': railResizing }"
      :style="railStyle"
    >
      <div class="rail__panel">
        <NuxtLink to="/admin" class="rail__brand">
          <KestrelUiBrand />
          <span class="rail__brand-word rail__label">Kestrel</span>
        </NuxtLink>

        <div v-if="!isPhone" class="rail__search">
          <KestrelAdminSearchTrigger rail />
        </div>

        <nav class="rail__navigation" :aria-label="t('nav.main')">
          <div ref="railNav" class="rail__nav" :class="{ 'rail__nav--scrolls': railResizable && railNavScrolls }">
            <KestrelAdminRailLink
              to="/admin"
              exact
              class="rail__item--dashboard"
              icon="home"
              :label="t('nav.dashboard')"
            />
            <KestrelAdminNav />
          </div>
          <div v-if="capabilities.has('insightsManifest') || hasSystemAccess" class="rail__foot">
            <KestrelAdminRailLink
              v-if="capabilities.has('insightsManifest')"
              to="/admin/insights"
              icon="chart"
              :label="t('nav.insights')"
            />
            <KestrelAdminSystemLink v-if="hasSystemAccess" />
          </div>
        </nav>

        <div class="rail__tools">
          <KestrelAdminRailTip :label="toggleLabel">
            <KestrelUiButton
              variant="bare"
              class="rail__item rail__toggle"
              :aria-label="toggleLabel"
              :aria-expanded="isPhone ? railOpen : undefined"
              :aria-controls="isPhone ? 'admin-rail' : undefined"
              @click="toggleRail"
            >
              <KestrelUiIcon :name="railCollapsed ? 'chevrons-right' : 'chevrons-left'" class="rail__icon" :size="20" />
              <span class="rail__label">{{ toggleText }}</span>
            </KestrelUiButton>
          </KestrelAdminRailTip>
        </div>
      </div>
      <KestrelAdminRailResize
        v-if="railResizable"
        :width="railWidth"
        :limit="railLimit"
        @resize="setRailWidth"
        @drag="railResizing = $event"
      />
    </aside>

    <KestrelAdminProgress />
    <main
      id="admin-main"
      class="admin__main"
      :class="{ 'admin__main--standalone': !framed, 'admin__main--flush': framed && flush }"
      tabindex="-1"
      :inert="isPhone && railOpen"
    >
      <KestrelIdleSessionEnded v-if="authenticated" /><KestrelTransferNotice
        v-if="framed && (capabilities.has('readRunningTransferJobs') || capabilities.has('readRunningTransferExports'))"
      /><KestrelBulkJobNotice v-if="framed && capabilities.has('listBulkJobs')" :key="accountEpoch" /><slot />
    </main>
    <KestrelAdminSearch v-if="framed" :key="accountEpoch" />
    <KestrelUiToasts />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/shell';
</style>
