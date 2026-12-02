<script setup lang="ts">
import { humanizeFieldName } from '../utils/humanize'
import type { BrokenReference, BrokenLink } from '#kestrel-admin/types/api'
import { linksRebuild, referencesRebuild } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { referrerPath } from '../utils/referrer-label'

const { t } = useT()
const deps = useActionDeps()
const hasReferences = computed(() => deps.capabilities.has('brokenReferences'))
const hasLinks = computed(() => deps.capabilities.has('brokenLinks'))
const canRebuildReferences = computed(() => deps.capabilities.has('rebuildReferences'))
const canRebuildLinks = computed(() => deps.capabilities.has('rebuildLinks'))

const refs = ref<BrokenReference[]>([])
const links = ref<BrokenLink[]>([])
const refsError = ref<string | null>(null)
const linksError = ref<string | null>(null)
const refsBusy = ref(false)
const linksBusy = ref(false)

async function loadRefs() {
  refsError.value = null
  try { refs.value = await deps.api<BrokenReference[]>(deps.capabilities.route('brokenReferences')) }
  catch (e) { refsError.value = failureText(t, t('refs.loadError'), toApiError(e)) }
}
async function loadLinks() {
  linksError.value = null
  try { links.value = (await deps.api<BrokenLink[]>(deps.capabilities.route('brokenLinks'))).filter((l) => l.ok === false) }
  catch (e) { linksError.value = failureText(t, t('references.links.loadError'), toApiError(e)) }
}

await Promise.all([hasReferences.value ? loadRefs() : null, hasLinks.value ? loadLinks() : null])

async function rebuildRefs() {
  const result = await runAction(referencesRebuild, {
    deps,
    ops: { setBusy: (on) => { refsBusy.value = on }, busy: () => refsBusy.value },
    refresh: loadRefs,
  })
  toastUnexpected(deps, result)
}
async function rebuildLinks() {
  const result = await runAction(linksRebuild, {
    deps,
    ops: { setBusy: (on) => { linksBusy.value = on }, busy: () => linksBusy.value },
    refresh: loadLinks,
  })
  toastUnexpected(deps, result)
}

const { collections } = useCollections()

function fromLink(type: string, id: string, locale: string | null) {
  const query = locale ? `?locale=${encodeURIComponent(locale)}` : ''
  const single = collections.value.find((c) => c.name === type)?.mode === 'single'
  return `${single ? `/admin/${type}` : referrerPath({ type, id, field: '' })}${query}`
}
</script>

<template>
  <section class="refs">
    <div class="refs__scroll">
      <section v-if="hasReferences" class="refs__section">
        <div class="refs__section-head">
          <h2 class="refs__section-title">{{ t('refs.title') }}</h2>
          <KestrelUiButton v-if="canRebuildReferences" type="button" size="sm" variant="secondary" :loading="refsBusy" @click="rebuildRefs">{{ t('refs.rebuild') }}</KestrelUiButton>
        </div>
        <KestrelUiAlert v-if="refsError" variant="error">{{ refsError }}</KestrelUiAlert>
        <KestrelUiEmptyState v-else-if="!refs.length" icon="check" :title="t('refs.empty.title')" :description="t('refs.empty.desc')" />
        <KestrelUiTable v-else :sticky="false">
          <template #head>
            <th>{{ t('refs.colReferrer') }}</th>
            <th>{{ t('refs.colField') }}</th>
            <th>{{ t('refs.colTarget') }}</th>
          </template>
          <template #body>
            <tr v-for="(r, i) in refs" :key="i">
              <td><NuxtLink :to="fromLink(r.fromType, r.fromId, r.locale)" class="refs__link">{{ humanizeFieldName(r.fromType) }} #{{ r.fromId }}</NuxtLink></td>
              <td>{{ r.field }}</td>
              <td class="refs__target">{{ r.toTarget }}/{{ r.toId }}</td>
            </tr>
          </template>
        </KestrelUiTable>
      </section>

      <section v-if="hasLinks" class="refs__section">
        <div class="refs__section-head">
          <h2 class="refs__section-title">{{ t('references.links.title') }}</h2>
          <KestrelUiButton v-if="canRebuildLinks" type="button" size="sm" variant="secondary" :loading="linksBusy" @click="rebuildLinks">{{ t('refs.rebuild') }}</KestrelUiButton>
        </div>
        <KestrelUiAlert v-if="linksError" variant="error">{{ linksError }}</KestrelUiAlert>
        <KestrelUiEmptyState v-else-if="!links.length" icon="check" :title="t('references.links.empty.title')" :description="t('references.links.empty.desc')" />
        <KestrelUiTable v-else :sticky="false">
          <template #head>
            <th>{{ t('refs.colReferrer') }}</th>
            <th>{{ t('references.links.colUrl') }}</th>
            <th>{{ t('references.links.colStatus') }}</th>
          </template>
          <template #body>
            <tr v-for="(l, i) in links" :key="i">
              <td><NuxtLink :to="fromLink(l.fromType, l.fromId, l.locale)" class="refs__link">{{ humanizeFieldName(l.fromType) }} #{{ l.fromId }}</NuxtLink></td>
              <td class="refs__target">{{ l.url }}</td>
              <td>{{ l.status ?? l.error ?? '—' }}</td>
            </tr>
          </template>
        </KestrelUiTable>
      </section>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .refs {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-height: 0;
    overflow: hidden;
    flex: 1 1 auto;

    &__scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow: auto;
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }

    &__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    &__section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
    }
    &__section-title {
      font-size: var(--text-lg);
      font-weight: var(--weight-bold);
    }
    &__link {
      color: var(--color-primary-text);
      text-decoration: none;
    }
    &__target {
      color: var(--color-text-muted);
    }
  }
}
</style>
