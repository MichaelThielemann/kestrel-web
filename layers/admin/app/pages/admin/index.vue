<script setup lang="ts">
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { humanizeFieldName } from '../../utils/humanize'
import type { Localized } from '#kestrel-admin/types/kestrel'
import type { ListPage, BrokenReference, BrokenLink, User } from '#kestrel-admin/types/api'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

interface DashCard { name: string; icon: string; labelSrc: Localized | undefined; mode: 'multi' | 'single'; placement: 'rail' | 'system' | 'account'; count: number | null; countError: string | null }

const { t, lang } = useT()
const capabilities = useCapabilities()
const { collections } = useCollections()
const api = useAdminApi()

const cards = ref<DashCard[]>(
  collections.value
    .filter((c) => c.nav !== false && c.placement !== 'account' && capabilities.hasVerb(c.name, c.mode === 'single' ? 'get' : 'listAll'))
    .map((c) => ({
      name: c.name,
      icon: c.icon ?? 'file-text',
      labelSrc: c.label?.plural,
      mode: c.mode,
      placement: c.placement,
      count: null,
      countError: null,
    })),
)
const mediaCount = ref<number | null>(null)
const mediaCountError = ref<string | null>(null)
const usersCount = ref<number | null>(null)
const usersCountError = ref<string | null>(null)
const brokenCount = ref(0)
const brokenError = ref<string | null>(null)

async function loadCounts() {
  await Promise.all([
    ...cards.value
      .filter((c) => c.mode === 'multi')
      .map(async (c) => {
        try {
          c.count = (await api<ListPage<unknown>>(capabilities.verbRoute(c.name, 'listAll'), { query: { limit: 1 } })).total
          c.countError = null
        } catch (e) {
          c.count = null
          c.countError = apiErrorText(t, e, t('dash.countError'))
        }
      }),
    capabilities.has('listMedia')
      ? (async () => {
          try {
            mediaCount.value = (await api<ListPage<unknown>>(capabilities.route('listMedia'), { query: { limit: 1 } })).total
            mediaCountError.value = null
          } catch (e) {
            mediaCount.value = null
            mediaCountError.value = apiErrorText(t, e, t('dash.countError'))
          }
        })()
      : Promise.resolve(),
    capabilities.has('listUsers')
      ? (async () => {
          try {
            usersCount.value = (await api<User[]>(capabilities.route('listUsers'))).length
            usersCountError.value = null
          } catch (e) {
            usersCount.value = null
            usersCountError.value = apiErrorText(t, e, t('dash.countError'))
          }
        })()
      : Promise.resolve(),
  ])
}

async function loadBroken() {
  try {
    const [refs, links] = await Promise.all([
      capabilities.has('brokenReferences') ? api<BrokenReference[]>(capabilities.route('brokenReferences')) : [],
      capabilities.has('brokenLinks') ? api<BrokenLink[]>(capabilities.route('brokenLinks')) : [],
    ])
    brokenCount.value = refs.length + links.filter((l) => l.ok === false).length
    brokenError.value = null
  } catch (e) {
    brokenCount.value = 0
    brokenError.value = apiErrorText(t, e, t('refs.loadError'))
  }
}

await Promise.all([loadCounts(), loadBroken()])

const hasAnyCard = computed(() => cards.value.length > 0 || capabilities.has('listMedia') || capabilities.has('listUsers'))
const noCollectionsDefined = computed(() => collections.value.length === 0)
</script>

<template>
  <section class="dash">
    <h1 class="dash__title">{{ t('dash.title') }}</h1>
    <p class="dash__lede">{{ t('dash.lede') }}</p>
    <p v-if="brokenError" class="dash__alert" role="alert">
      <KestrelUiIcon name="triangle-alert" :size="18" />
      <span>{{ brokenError }}</span>
    </p>
    <NuxtLink v-else-if="brokenCount" to="/admin/system?tab=references" class="dash__alert">
      <KestrelUiIcon name="triangle-alert" :size="18" />
      <span>{{ t('refs.dashAlert', { n: brokenCount }) }}</span>
    </NuxtLink>
    <KestrelDashDeliveryAlert v-if="capabilities.has('eventsDeliveryStatus')" />
    <KestrelDashDeliveryStaleAlert v-if="capabilities.has('pagesStaleStatus')" />
    <KestrelDashReplicationAlert v-if="capabilities.has('replicationStatus')" />
    <KestrelUiEmptyState
      v-if="!hasAnyCard"
      icon="layout-grid"
      :title="noCollectionsDefined ? t('dash.empty.title') : t('dash.empty.unavailable.title')"
      :description="noCollectionsDefined ? t('dash.empty.desc') : t('capability.unavailable')"
    />
    <ul v-else class="dash__grid">
      <li v-for="c in cards" :key="c.name">
        <NuxtLink :to="c.placement === 'system' ? `/admin/system?tab=${c.name}` : `/admin/${c.name}`" class="dash__card">
          <KestrelUiIcon :name="c.icon" class="dash__icon" size="1.5rem" />
          <span class="dash__name">{{ resolveLocalized(c.labelSrc, lang) ?? humanizeFieldName(c.name) }}</span>
          <span class="dash__mode">{{ c.mode === 'single' ? t('dash.mode.singleton') : (c.count ?? '—') }}</span>
          <span v-if="c.countError" class="dash__tile-error" role="alert">{{ c.countError }}</span>
        </NuxtLink>
      </li>
      <li v-if="capabilities.has('listMedia')">
        <NuxtLink to="/admin/media" class="dash__card">
          <KestrelUiIcon name="image" class="dash__icon" size="1.5rem" />
          <span class="dash__name">{{ t('media.title') }}</span>
          <span class="dash__mode">{{ mediaCount ?? '—' }}</span>
          <span v-if="mediaCountError" class="dash__tile-error" role="alert">{{ mediaCountError }}</span>
        </NuxtLink>
      </li>
      <li v-if="capabilities.has('listUsers')">
        <NuxtLink to="/admin/system?tab=users" class="dash__card">
          <KestrelUiIcon name="users" class="dash__icon" size="1.5rem" />
          <span class="dash__name">{{ t('users.title') }}</span>
          <span class="dash__mode">{{ usersCount ?? '—' }}</span>
          <span v-if="usersCountError" class="dash__tile-error" role="alert">{{ usersCountError }}</span>
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .dash {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    overflow-y: auto;

    &__title {
      font-size: var(--text-xl);
      font-weight: var(--weight-bold);
    }
    &__lede {
      color: var(--color-text-muted);
      font-size: var(--text-base);
    }

    &__alert {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      align-self: flex-start;
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--color-warning);
      border-radius: var(--radius-md);
      color: var(--color-warning-text);
      font-size: var(--text-sm);
      font-weight: var(--weight-medium);
      text-decoration: none;
    }
    &__grid {
      list-style: none;
      margin: var(--space-3) 0 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
      gap: var(--space-4);
    }
    &__card {
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
      padding: var(--space-4);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      background: var(--color-surface);
      text-decoration: none;
      color: var(--color-text);
      transition: border-color var(--motion-fast) var(--ease-standard);

      &:hover {
        border-color: var(--color-border-strong);
      }
      &:focus-visible {
        border-color: var(--color-primary);
      }
    }
    &__icon {
      color: var(--color-primary-text);
    }
    &__name {
      font-weight: var(--weight-medium);
    }
    &__mode {
      font-size: var(--text-sm);
      color: var(--color-text-muted);
    }
    &__tile-error {
      font-size: var(--text-xs);
      color: var(--color-danger);
    }
  }
}
</style>
