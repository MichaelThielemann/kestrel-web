<script setup lang="ts">
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { humanizeFieldName } from '../../utils/humanize'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { switchSystemTab } from '#kestrel-admin/actions/editor'
import type { NavigatePort } from '#kestrel-admin/actions/types'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { isSystemFeatureTab, useSystemTabs } from '../../composables/useSystemTabs'
import { confirmDiscard } from '#kestrel-admin/composables/useUnsavedGuard'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'
import type { ComponentPublicInstance } from 'vue'
import { isSingletonActionsEditor } from '../../utils/editor-expose'
import { CREATE_PANEL, type CreatePanel } from '../../utils/system-bar'
import { useSystemBarMenu } from '../../composables/useSystemBarMenu'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const route = useRoute()
const router = useRouter()
const { t, lang } = useT()
const isPhone = useIsPhone()
const deps = useActionDeps()
const capabilities = useCapabilities()
const { schema } = useSchema()
const { has } = useFeatures()
const { tabIds: TAB_IDS, visibleTabs, hasAccess, systemCollections, canEventsQueue } = useSystemTabs()
const localeParam = computed(() => (typeof route.query.locale === 'string' ? route.query.locale.trim() || undefined : undefined))

function tabDef(name: string) {
  return systemCollections.value.find((c) => c.name === name) ?? null
}

function tabTitle(tab: string): string {
  if (isSystemFeatureTab(tab)) return t(`system.tabs.${tab}`)
  return resolveLocalized(tabDef(tab)?.label?.singular, lang.value) ?? humanizeFieldName(tab)
}

const activeTab = computed<string>(() => {
  const fallback = visibleTabs.value[0] ?? ''
  const raw = typeof route.query.tab === 'string' ? route.query.tab : ''
  const id = TAB_IDS.value.includes(raw) ? raw : fallback
  return visibleTabs.value.includes(id) ? id : fallback
})
let pendingTab: string | null = null

const tabItems = computed(() => visibleTabs.value.map((id) => ({ id, label: tabTitle(id) })))
useAdminTitle(() => (activeTab.value === '' ? t('system.title') : `${tabTitle(activeTab.value)} · ${t('system.title')}`))

const titleRef = ref<HTMLElement | null>(null)
const singleton = shallowRef<{ tab: string, instance: ComponentPublicInstance } | null>(null)
function setSingleton(tab: string, el: Element | ComponentPublicInstance | null) {
  if (el !== null && !(el instanceof Element)) {
    if (singleton.value?.instance !== el) singleton.value = { tab, instance: el }
  } else if (singleton.value?.tab === tab) {
    singleton.value = null
  }
}
type SingletonRef = (el: Element | ComponentPublicInstance | null) => void
const singletonRefs = new Map<string, SingletonRef>()
function singletonRef(tab: string): SingletonRef {
  let setter = singletonRefs.get(tab)
  if (setter === undefined) {
    setter = (el) => setSingleton(tab, el)
    singletonRefs.set(tab, setter)
  }
  return setter
}
const singletonEditor = computed(() => {
  const held = singleton.value
  if (held === null || held.tab !== activeTab.value) return null
  const editor = 'editor' in held.instance ? held.instance.editor : null
  return isSingletonActionsEditor(editor) ? editor : null
})
const singletonPresenceEnabled = computed(() => {
  const held = singleton.value
  return held !== null && held.tab === activeTab.value && 'presenceEnabled' in held.instance && held.instance.presenceEnabled === true
})
const singletonPresent = computed<string[]>(() => {
  const held = singleton.value
  if (held === null || held.tab !== activeTab.value || !('present' in held.instance)) return []
  const present: unknown = held.instance.present
  return Array.isArray(present) ? present.filter((name): name is string => typeof name === 'string') : []
})

const reservedSingletons = computed(() => systemCollections.value.filter((entry) => visibleTabs.value.includes(entry.name) && capabilities.hasVerb(entry.name, 'set')))
const presenceInLists = computed(() => (has('presence') ? (schema.value?.presenceInLists ? 'shown' : 'hidden') : null))
const managesSettings = computed(() => capabilities.hasVerb('settings', 'set'))
const reservedPresence = computed(() => reservedSingletons.value.some((entry) => capabilities.hasVerb(entry.name, 'presence')))

const createPanel = shallowRef<CreatePanel | null>(null)
provide(CREATE_PANEL, createPanel)
const barMenu = useSystemBarMenu(singletonEditor)

watch(activeTab, (next, previous) => {
  if (previous === undefined || next === previous || visibleTabs.value.includes(previous)) return
  titleRef.value?.focus()
})

const navigate: NavigatePort = async (d) => (d.kind === 'path' ? navigateTo(d.to) : router.replace({ query: d.query }))

async function setTab(value: unknown) {
  const id = String(value)
  if (id === pendingTab) return
  pendingTab = id
  try {
    const result = await runAction(switchSystemTab, {
      t,
      confirm: confirmDiscard,
      navigate,
      tabs: TAB_IDS.value,
      activeTab: activeTab.value,
      tab: id,
      query: route.query,
    })
    toastUnexpected(deps, result)
  } finally {
    pendingTab = null
  }
}
</script>

<template>
  <section class="system" :class="{ 'system--presence': singletonPresenceEnabled && singletonEditor?.canWrite }">
    <KestrelAdminBar tabbed :more-items="barMenu.items.value" @more-select="barMenu.select">
      <template #title>
        <h1 ref="titleRef" class="admin-bar__title system__title" tabindex="-1">{{ t('system.title') }}</h1>
      </template>
      <template v-if="hasAccess" #tabs>
        <KestrelUiTabList
          class="system__tablist"
          :tabs="tabItems"
          :model-value="activeTab"
          id-prefix="system"
          :label="t('system.tabsLabel')"
          overflow="menu"
          @update:model-value="setTab"
        />
      </template>
      <template #reserve>
        <KestrelSystemBarReserve :singletons="reservedSingletons" :presence="reservedPresence" :create="capabilities.has('createUser')" />
      </template>
      <template v-if="singletonEditor?.canWrite && !isPhone" #secondary>
        <KestrelSingletonActions part="secondary" :editor="singletonEditor" />
      </template>
      <template #default="{ primaryFirst }">
        <KestrelSingletonActions v-if="singletonEditor?.canWrite" part="primary" :editor="singletonEditor" :present="singletonPresent" :presence-enabled="singletonPresenceEnabled" :primary-first="primaryFirst" />
        <KestrelUiButton v-else-if="createPanel?.canCreate" type="button" variant="primary" size="md" icon="plus" @click="createPanel.openCreate()">{{ t('users.new') }}</KestrelUiButton>
      </template>
    </KestrelAdminBar>

    <div v-if="hasAccess" class="system__tabs">
      <div v-for="tab in visibleTabs" :id="`system-panel-${tab}`" :key="tab" role="tabpanel" class="system__panel" :class="{ 'system__panel--form': !isSystemFeatureTab(tab) }" :aria-labelledby="`system-tab-${tab}`" :hidden="tab !== activeTab">
        <Suspense v-if="tab === activeTab">
          <KestrelSystemUsers v-if="tab === 'users'" />
          <KestrelSystemTransfer v-else-if="tab === 'transfer'" />
          <KestrelSystemReferences v-else-if="tab === 'references'" />
          <KestrelSystemDelivery v-else-if="tab === 'delivery'" />
          <KestrelSystemPaths v-else-if="tab === 'paths'" />
          <KestrelSystemReplication v-else-if="tab === 'replication'" />
          <KestrelSystemMigrations v-else-if="tab === 'migrations'" />
          <KestrelSystemEvents v-else-if="tab === 'events' && canEventsQueue" />
          <KestrelSystemEventsInline v-else-if="tab === 'events'" />
          <KestrelSystemImages v-else-if="tab === 'images'" />
          <KestrelSingletonEditor v-else-if="tabDef(tab)" :ref="singletonRef(tab)" :bar="false" :collection="tab" :title="tabTitle(tab)" :locale-param="tabDef(tab)?.translatable ? localeParam : undefined" />
          <template #fallback>
            <p class="system__loading" role="status"><KestrelUiSpinner :size="16" />{{ t('system.loading') }}</p>
          </template>
        </Suspense>
        <KestrelUiFactList v-if="tab === 'settings' && presenceInLists" class="system__presence-lists" labels="secondary">
          <dt>{{ t('presence.lists.term') }}</dt>
          <dd>{{ t(`presence.lists.${presenceInLists}`) }}</dd>
          <dd v-if="managesSettings" class="system__presence-hint">{{ t('presence.lists.configured') }}</dd>
        </KestrelUiFactList>
      </div>
    </div>
    <p v-else class="system__missing">{{ t('capability.unavailable') }}</p>
  </section>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .system {
    @include mixins.page-frame;
    @media (max-width: 40rem) {
      .admin-bar__actions {
        flex: 1 0 100%;
      }
    }

    @media (max-width: 23.7rem) {
      &--presence > .admin-bar > .admin-bar__actions {
        align-content: flex-start;
        block-size: auto;
        min-block-size: calc(2 * var(--k-h-control) + var(--k-space-6));
      }
    }

    &__presence-lists {
      margin-block-start: var(--k-space-16);
    }

    &__presence-hint {
      grid-column: 2;
      color: var(--k-text-secondary);
      font-weight: var(--k-weight-regular);

      @media (max-width: 48rem) {
        grid-column: 1 / -1;
      }
    }

    &__tablist {
      max-width: 100%;
    }

    &__tabs {
      @include mixins.page-body;
      gap: 0;
      padding: 0;
      overflow: hidden;
      --ui-table-sticky-top: 0px;
    }

    &__panel {
      flex: 1 1 auto;
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;

      &[hidden] {
        display: none;
      }

      background: var(--k-bg-surface);

      &:not(.system__panel--form) {
        --ui-table-end-line: var(--k-line);
      }

      &--form {
        overflow-y: auto;
        padding: var(--k-space-12);

        &:has(> .system__presence-lists) > .singleton {
          flex: 0 0 auto;
          overflow: visible;
        }

        &:has(> .singleton--stacked) {
          padding: 0;

          > .singleton {
            margin: 0;
            padding: 0;
          }

          > .singleton > .editor {
            padding: var(--k-space-12);
          }
        }
      }

      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: calc(-1 * var(--k-focus-width));
      }
    }

    &__loading {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      padding: var(--k-space-12);
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__missing {
      padding: var(--k-space-12);
      color: var(--k-text-secondary);
    }
  }
}
</style>
