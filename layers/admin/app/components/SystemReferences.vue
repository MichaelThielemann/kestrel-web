<script setup lang="ts">
import type { BrokenReference, BrokenLink } from '#kestrel-admin/types/api'
import { linksRebuild, referencesRebuild } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { collectionLabel, fieldPathLabel, isTechnicalId, referrerHref } from '../utils/referrer-label'
import { failureText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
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

const records = computed(() => [...refs.value, ...links.value].map((r) => ({ type: r.fromType, id: r.fromId, field: '' })))
const { displayOf, docOf } = useReferrerLabels(records)
const { blocks } = useBlocks()
const blocksByName = computed(() => Object.fromEntries(blocks.value.map((block) => [block.name, block])))
const collectionOf = (type: string) => collections.value.find((c) => c.name === type)

function fromLink(type: string, id: string, locale: string | null) {
  return referrerHref({ type, id, field: '' }, collections.value, locale ? `?locale=${encodeURIComponent(locale)}` : '')
}

function fieldText(r: { fromType: string, fromId: string, field: string }): string {
  return fieldPathLabel(r.field, {
    fields: collectionOf(r.fromType)?.fields,
    doc: docOf({ type: r.fromType, id: r.fromId, field: '' }),
    blocks: blocksByName.value,
    lang: lang.value,
    t,
    fallback: t('refs.fieldContent'),
  })
}

const recordText = (type: string, id: string): string => displayOf({ type, id, field: '' })

function targetText(target: string, id: string): string {
  const collection = collectionLabel(collectionOf(target), target, lang.value)
  return isTechnicalId(id) ? t('refs.targetGoneUnnamed', { collection }) : t('refs.targetGone', { collection, name: id })
}

const urlParts = (url: string): string[] => url.split(/(?<=[/.])/)

function linkTone(link: BrokenLink): 'warning' | 'danger' {
  const status = link.status ?? 0
  return status === 401 || status === 403 || status === 429 ? 'warning' : 'danger'
}

function linkProblem(link: BrokenLink): string {
  const status = link.status ?? 0
  if (status === 404 || status === 410) return t('references.links.problem.notFound')
  if (status === 401 || status === 403) return t('references.links.problem.denied')
  if (status === 429) return t('references.links.problem.limited')
  if (status >= 500) return t('references.links.problem.server')
  return t('references.links.problem.unreachable')
}
</script>

<template>
  <section class="refs">
    <div class="refs__scroll">
      <section v-if="hasReferences" class="refs__section">
        <div class="refs__section-head">
          <h2 class="refs__section-title">{{ t('refs.title') }}</h2>
          <KestrelUiButton v-if="canRebuildReferences" type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="refsBusy" @click="rebuildRefs">{{ t('refs.rebuild') }}</KestrelUiButton>
        </div>
        <KestrelUiAlert v-if="refsError" variant="error">{{ refsError }}</KestrelUiAlert>
        <KestrelUiEmptyState v-else-if="!refs.length" icon="check" :title="t('refs.empty.title')" :description="t('refs.empty.desc')" />
        <KestrelUiTable v-else :sticky="false" stack class="refs__table">
          <template #head>
            <th scope="col">{{ t('refs.colReferrer') }}</th>
            <th scope="col">{{ t('refs.colField') }}</th>
            <th scope="col">{{ t('refs.colTarget') }}</th>
          </template>
          <template #body>
            <tr v-for="(r, i) in refs" :key="i">
              <td><NuxtLink :to="fromLink(r.fromType, r.fromId, r.locale)" class="refs__link">{{ recordText(r.fromType, r.fromId) }}</NuxtLink></td>
              <td>{{ fieldText(r) }}</td>
              <td class="refs__target">{{ targetText(r.toTarget, r.toId) }}</td>
            </tr>
          </template>
        </KestrelUiTable>
      </section>

      <section v-if="hasLinks" class="refs__section">
        <div class="refs__section-head">
          <h2 class="refs__section-title">{{ t('references.links.title') }}</h2>
          <KestrelUiButton v-if="canRebuildLinks" type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="linksBusy" @click="rebuildLinks">{{ t('refs.rebuild') }}</KestrelUiButton>
        </div>
        <KestrelUiAlert v-if="linksError" variant="error">{{ linksError }}</KestrelUiAlert>
        <KestrelUiEmptyState v-else-if="!links.length" icon="check" :title="t('references.links.empty.title')" :description="t('references.links.empty.desc')" />
        <KestrelUiTable v-else :sticky="false" stack class="refs__table">
          <template #head>
            <th scope="col">{{ t('refs.colReferrer') }}</th>
            <th scope="col">{{ t('references.links.colUrl') }}</th>
            <th scope="col">{{ t('references.links.colStatus') }}</th>
          </template>
          <template #body>
            <tr v-for="(l, i) in links" :key="i">
              <td><NuxtLink :to="fromLink(l.fromType, l.fromId, l.locale)" class="refs__link">{{ recordText(l.fromType, l.fromId) }}</NuxtLink></td>
              <td class="refs__target"><template v-for="(part, n) in urlParts(l.url)" :key="n">{{ part }}<wbr></template></td>
              <td><KestrelUiBadge class="refs__problem" :variant="linkTone(l)">{{ linkProblem(l) }}</KestrelUiBadge></td>
            </tr>
          </template>
        </KestrelUiTable>
      </section>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .refs {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    min-height: 0;
    overflow: hidden;
    flex: 1 1 auto;

    &__scroll {
      flex: 1 1 auto;
      min-height: 0;
      overflow: auto;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-10);
    }

    &__section {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
    }
    &__section-head {
      @include mixins.section-head;
    }
    &__section-title {
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
    }
    &__link {
      color: var(--k-accent);
      text-decoration: none;
    }
    &__target {
      color: var(--k-text-secondary);
    }
  }

  .refs__table .refs__problem {
    flex-shrink: 1;
    min-inline-size: 0;
    white-space: normal;
  }
}
</style>
