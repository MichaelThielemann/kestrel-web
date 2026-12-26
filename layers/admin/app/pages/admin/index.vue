<script setup lang="ts">
import { pauseOf, type ServerPause } from '#kestrel-admin/utils/server-pause'
import { askingAs } from '#kestrel-admin/utils/asking-as'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { usePauseRetry } from '#kestrel-admin/composables/usePauseRetry'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { humanizeFieldName } from '../../utils/humanize'
import type { Localized } from '#kestrel-admin/types/kestrel'
import type { ListPage, BrokenReference, BrokenLink, User } from '#kestrel-admin/types/api'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useT } from '#kestrel-admin/composables/useT'
import { usePresenceMarks } from '#kestrel-admin/composables/usePresenceMarks'
import { noticeIcon } from '../../utils/notice-icon'
import { pluralRule } from '../../utils/validation-text'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

interface DashCard { name: string; icon: string; labelSrc: Localized | undefined; mode: 'multi' | 'single'; placement: 'rail' | 'system' | 'account'; count: number | null; countError: DisplayText | null }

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
const mediaCountError = ref<DisplayText | null>(null)
const usersCount = ref<number | null>(null)
const usersCountError = ref<DisplayText | null>(null)
const brokenCount = ref(0)
const brokenError = ref<DisplayText | null>(null)
const brokenPause = ref<ServerPause | null>(null)

const presence = usePresenceMarks(() => cards.value.filter((c) => c.mode === 'single').map((c) => ({ collection: c.name })))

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
          c.countError = apiErrorDisplay(t, e, t('dash.countError'))
        }
      }),
    capabilities.has('listMedia')
      ? (async () => {
          try {
            mediaCount.value = (await api<ListPage<unknown>>(capabilities.route('listMedia'), { query: { limit: 1 } })).total
            mediaCountError.value = null
          } catch (e) {
            mediaCount.value = null
            mediaCountError.value = apiErrorDisplay(t, e, t('dash.countError'))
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
            usersCountError.value = apiErrorDisplay(t, e, t('dash.countError'))
          }
        })()
      : Promise.resolve(),
  ])
}

async function loadBroken(background?: boolean) {
  const client = askingAs(api, background)
  try {
    const [refs, links] = await Promise.all([
      capabilities.has('brokenReferences') ? client<BrokenReference[]>(capabilities.route('brokenReferences')) : [],
      capabilities.has('brokenLinks') ? client<BrokenLink[]>(capabilities.route('brokenLinks')) : [],
    ])
    brokenCount.value = refs.length + links.filter((l) => l.ok === false).length
    brokenError.value = null
    brokenPause.value = null
  } catch (e) {
    brokenCount.value = 0
    brokenError.value = apiErrorDisplay(t, e, t('refs.loadError'))
    brokenPause.value = pauseOf(toApiError(e))
  }
}
usePauseRetry(() => brokenPause.value, loadBroken)

const loading = ref(true)
void Promise.all([loadCounts(), loadBroken()]).finally(() => { loading.value = false })

const countFailures = computed(() => [
  ...cards.value.map((c) => ({ label: resolveLocalized(c.labelSrc, lang.value) ?? humanizeFieldName(c.name), message: c.countError })),
  { label: t('media.title'), message: mediaCountError.value },
  { label: t('users.title'), message: usersCountError.value },
].filter((f): f is { label: string, message: DisplayText } => f.message !== null))
const countShort = (message: DisplayText | null) => (message === null ? null : t('dash.countError'))

const hasAnyCard = computed(() => cards.value.length > 0 || capabilities.has('listMedia') || capabilities.has('listUsers'))
const noCollectionsDefined = computed(() => collections.value.length === 0)
</script>

<template>
  <section class="dash">
    <KestrelAdminBar :title="t('dash.title')" />

    <div class="dash__body">
      <div class="dash__notices">
        <KestrelUiAlert v-if="countFailures.length > 0" variant="error" band><div v-for="f in countFailures" :key="f.label" class="dash__failure"><strong>{{ f.label }}:</strong> <KestrelUiMessageLines :text="f.message" /></div></KestrelUiAlert>
        <KestrelPauseAlert :pause="brokenPause" :text="brokenError" variant="error" band @again="loadBroken()" />
        <NuxtLink v-if="!brokenError && brokenCount" to="/admin/system?tab=references" class="dash__alert">
          <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
          <span class="dash__title">{{ t(`refs.dashAlert_${pluralRule(lang, brokenCount)}`, { n: brokenCount }) }}<KestrelUiIcon name="chevron-right" :size="14" /></span>
        </NuxtLink>
        <KestrelDashDeliveryAlert v-if="capabilities.has('eventsDeliveryStatus')" />
        <KestrelDashDeliveryStaleAlert v-if="capabilities.has('pagesStaleStatus')" />
        <KestrelDashReplicationAlert v-if="capabilities.has('replicationStatus')" />
        <KestrelDashImagesFailedAlert v-if="capabilities.has('imagesStatus')" />
        <KestrelDashMigrationsAlert v-if="capabilities.has('listMigrations')" />
      </div>

      <div v-if="!hasAnyCard" class="dash__empty">
        <KestrelUiEmptyState
          icon="layout-grid"
          :title="noCollectionsDefined ? t('dash.empty.title') : t('dash.empty.unavailable.title')"
          :description="noCollectionsDefined ? t('dash.empty.desc') : t('capability.unavailable')"
        />
      </div>
      <KestrelUiStatStrip v-else :label="t('dash.statsLabel')" :busy="loading" :busy-label="t('dash.loading')" :done-label="t('dash.loaded')">
        <KestrelUiStat
          v-for="c in cards"
          :key="c.name"
          :to="c.placement === 'system' ? `/admin/system?tab=${c.name}` : `/admin/${c.name}`"
          :label="resolveLocalized(c.labelSrc, lang) ?? humanizeFieldName(c.name)"
          :value="c.mode === 'single' ? t('dash.mode.singleton') : c.count"
          :plain="c.mode === 'single'"
          :error="countShort(c.countError)"
          :loading="loading && c.mode === 'multi'"
        >
          <template v-if="c.mode === 'single' && presence.enabled(c.name)" #beside>
            <KestrelPresenceMark :names="presence.of(c.name)" :label="resolveLocalized(c.labelSrc, lang) ?? humanizeFieldName(c.name)" />
          </template>
        </KestrelUiStat>
        <KestrelUiStat v-if="capabilities.has('listMedia')" to="/admin/media" :label="t('media.title')" :value="mediaCount" :error="countShort(mediaCountError)" :loading="loading" />
        <KestrelUiStat v-if="capabilities.has('listUsers')" to="/admin/system?tab=users" :label="t('users.title')" :value="usersCount" :error="countShort(usersCountError)" :loading="loading" />
      </KestrelUiStatStrip>
    </div>
  </section>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .dash {
    @include mixins.page-frame;

    &__body {
      @include mixins.page-body;
      gap: 0;
      padding: 0;
    }

    &__notices {
      display: flex;
      flex-direction: column;

      &:empty {
        display: none;
      }
    }

    &__failure {
      margin: 0;

      + .dash__failure {
        margin-block-start: var(--k-space-4);
      }
    }

    &__empty {
      padding: var(--k-space-12);
    }

    &__title {
      display: inline-flex;
      align-self: flex-start;
      align-items: center;
      gap: var(--k-space-4);
      color: var(--k-accent);
      font-weight: var(--k-weight-semibold);
      text-decoration: none;
      text-underline-offset: 2px;

      > .ui-icon {
        flex: none;
      }
    }

    a.dash__title,
    a.dash__alert > .dash__title {
      @include mixins.hover {
        color: var(--k-accent-hover);
        text-decoration: underline;
      }
    }

    a.dash__title:focus-visible,
    a.dash__alert:focus-visible > .dash__title {
      text-decoration: underline;
    }

    a.dash__alert:hover > .dash__title {
      color: var(--k-accent-hover);
      text-decoration: underline;
    }

    &__alert {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-8);
      padding: var(--k-space-8) var(--k-space-12);
      border: 0;
      border-block-end: var(--k-line) solid var(--k-border);
      background: var(--k-warning-tint);
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);

      > .ui-icon {
        flex: 0 0 auto;
        margin-top: var(--k-space-2);
        color: var(--k-warning-icon);
      }

      &:is(a) {
        text-decoration: none;

        @include mixins.hover {
          border-block-end-color: var(--k-border-strong);
        }
      }

      &--error {
        background: var(--k-danger-tint);

        > .ui-icon {
          color: var(--k-danger);
        }
      }
    }
  }
}
</style>
