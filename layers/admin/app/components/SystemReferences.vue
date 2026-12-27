<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { BrokenReference, BrokenLink } from '#kestrel-admin/types/api'
import { linksRebuild, referencesRebuild } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { collectionLabel, fieldPathLabel, isTechnicalId, referrerHref } from '../utils/referrer-label'
import { trashName } from '../utils/collection-trash'
import { targetKey, trashedTargets } from '../utils/trashed-targets'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { askingAs } from '#kestrel-admin/utils/asking-as'
import { pauseOf, pausePercent, type ServerPause } from '#kestrel-admin/utils/server-pause'
import { formatCount } from '#kestrel-admin/utils/count-format'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { usePauseRetry } from '#kestrel-admin/composables/usePauseRetry'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
const deps = useActionDeps()
const hasReferences = computed(() => deps.capabilities.has('brokenReferences'))
const hasLinks = computed(() => deps.capabilities.has('brokenLinks'))
const canRebuildReferences = computed(() => deps.capabilities.has('rebuildReferences'))
const canRebuildLinks = computed(() => deps.capabilities.has('rebuildLinks'))

const { schema } = useSchema()
const refsLimited = computed(() => schema.value?.reports?.references === true)
const linksLimited = computed(() => schema.value?.reports?.links === true)
const emptyText = computed(() => ({
  refsTitle: refsLimited.value ? t('refs.empty.title.scoped') : t('refs.empty.title'),
  refsDesc: refsLimited.value ? t('refs.empty.desc.scoped') : t('refs.empty.desc'),
  linksTitle: linksLimited.value ? t('references.links.empty.title.scoped') : t('references.links.empty.title'),
  linksDesc: linksLimited.value ? t('references.links.empty.desc.scoped') : t('references.links.empty.desc'),
}))

const refs = ref<BrokenReference[]>([])
const links = ref<BrokenLink[]>([])
const trashed = shallowRef<Awaited<ReturnType<typeof trashedTargets>>>(new Map())
const refsError = ref<DisplayText | null>(null)
const linksError = ref<DisplayText | null>(null)
const refsPause = ref<ServerPause | null>(null)
const refsBusy = ref(false)
const linksBusy = ref(false)

async function loadRefs(background?: boolean) {
  try {
    refs.value = await askingAs(deps.api, background)<BrokenReference[]>(deps.capabilities.route('brokenReferences'))
    refsError.value = null
    refsPause.value = null
    void trashedTargets(
      askingAs(deps.api, background),
      deps.capabilities,
      refs.value.map(({ toTarget, toId }) => ({ to: toTarget, id: toId })),
    ).then((found) => {
      trashed.value = found
    })
  } catch (e) {
    refsError.value = apiErrorDisplay(t, e, t('refs.loadError'))
    refsPause.value = pauseOf(toApiError(e))
  }
}
usePauseRetry(() => refsPause.value, loadRefs)
const alertId = useId()
const rebuildRuns = computed(() => refsPause.value !== null && refsPause.value.retryable && !refsPause.value.failed)
const offersRebuild = computed(
  () => canRebuildReferences.value && refsPause.value?.reason !== 'reference-index-migration-pending',
)
const progress = computed(() => {
  const pause = refsPause.value
  if (pause === null || pause.done === undefined || !pause.total) return null
  const text = t('refs.progress', {
    done: formatCount(pause.done, lang.value),
    total: formatCount(pause.total, lang.value),
  })
  return { value: pausePercent(pause)!, text }
})
async function loadLinks() {
  try {
    links.value = (await deps.api<BrokenLink[]>(deps.capabilities.route('brokenLinks'))).filter((l) => l.ok === false)
    linksError.value = null
  } catch (e) {
    linksError.value = apiErrorDisplay(t, e, t('references.links.loadError'))
  }
}

const refsPanel = ref<{ focusTitle: () => void } | null>(null)
const linksPanel = ref<{ focusTitle: () => void } | null>(null)
const refsRetry = useLoadRetry(loadRefs, () => refsError.value !== null, refsPanel)
const linksRetry = useLoadRetry(loadLinks, () => linksError.value !== null, linksPanel)
await Promise.all([hasReferences.value ? loadRefs() : null, hasLinks.value ? loadLinks() : null])

async function rebuildRefs() {
  const result = await runAction(referencesRebuild, {
    deps,
    ops: {
      setBusy: (on) => {
        refsBusy.value = on
      },
      busy: () => refsBusy.value,
    },
    refresh: loadRefs,
  })
  toastUnexpected(deps, result)
}
async function rebuildLinks() {
  const result = await runAction(linksRebuild, {
    deps,
    ops: {
      setBusy: (on) => {
        linksBusy.value = on
      },
      busy: () => linksBusy.value,
    },
    refresh: loadLinks,
  })
  toastUnexpected(deps, result)
}

const { collections } = useCollections()

const records = computed(() =>
  [...refs.value, ...links.value].map((r) => ({ type: r.fromType, id: r.fromId, fields: [] })),
)
const { displayOf, docOf } = useReferrerLabels(records)
const { blocks } = useBlocks()
const blocksByName = computed(() => Object.fromEntries(blocks.value.map((block) => [block.name, block])))
const collectionOf = (type: string) => collections.value.find((c) => c.name === type)

function fromLink(type: string, id: string, locale: string | null) {
  return referrerHref(
    { type, id, fields: [] },
    collections.value,
    locale ? `?locale=${encodeURIComponent(locale)}` : '',
  )
}

function fieldText(r: { fromType: string; fromId: string; field: string }): string {
  return fieldPathLabel(r.field, {
    fields: collectionOf(r.fromType)?.fields,
    doc: docOf({ type: r.fromType, id: r.fromId, fields: [] }),
    blocks: blocksByName.value,
    lang: lang.value,
    t,
    fallback: t('refs.fieldContent'),
  })
}

const recordText = (type: string, id: string): string => displayOf({ type, id, fields: [] })

function targetText(target: string, id: string): string {
  const file = target === 'media' && !collectionOf(target)
  const collection = file ? t('media.typeFile') : collectionLabel(collectionOf(target), target, lang.value)
  const held = trashed.value.get(targetKey({ to: target, id }))
  if (held !== undefined)
    return t('refs.targetInTrash', {
      target: t('refs.targetDeleted', {
        collection,
        name: 'filename' in held ? held.filename : trashName(held, t('common.untitled'), collectionOf(target)?.fields),
      }),
    })
  if (!isTechnicalId(id)) return t('refs.targetGone', { collection, name: id })
  return file ? t('refs.targetFileGone') : t('refs.targetGoneUnnamed', { collection })
}

const urlParts = (url: string): string[] => url.split(/(?<=[/.])/)

const refsPill = computed(() =>
  refsPause.value !== null
    ? {
        variant: 'warning' as const,
        text: t(
          !refsPause.value.retryable
            ? 'refs.pillUnavailable'
            : refsPause.value.failed
              ? 'refs.pillFailed'
              : 'refs.pillWaiting',
        ),
      }
    : pillFor(refs.value.length, refsError.value, 'danger', refsLimited.value),
)
const linksPill = computed(() =>
  pillFor(
    links.value.length,
    linksError.value,
    links.value.some((l) => linkProblem(l).tone === 'danger') ? 'danger' : 'warning',
    linksLimited.value,
  ),
)

function pillFor(
  count: number,
  error: DisplayText | null,
  tone: 'warning' | 'danger',
  limited: boolean,
): { variant: 'success' | 'warning' | 'danger'; text: string } {
  if (error !== null) return { variant: 'danger', text: t('refs.pillUnavailable') }
  return count === 0
    ? { variant: 'success', text: limited ? t('refs.pillClean.scoped') : t('refs.pillClean') }
    : { variant: tone, text: limited ? t('refs.pillBroken.scoped', { n: count }) : t('refs.pillBroken', { n: count }) }
}

function linkProblem(link: BrokenLink): { text: string; tone: 'warning' | 'danger' } {
  const status = link.status ?? 0
  if (status === 404 || status === 410) return { text: t('references.links.problem.notFound'), tone: 'danger' }
  if (status === 401 || status === 403) return { text: t('references.links.problem.denied'), tone: 'warning' }
  if (status === 429) return { text: t('references.links.problem.limited'), tone: 'warning' }
  if (status >= 500) return { text: t('references.links.problem.server'), tone: 'danger' }
  return { text: t('references.links.problem.unreachable'), tone: 'danger' }
}
</script>

<template>
  <div class="refs">
    <KestrelUiLiveStatus :message="refsRetry.recovered.value || linksRetry.recovered.value" />
    <KestrelUiPanel
      v-if="hasReferences"
      ref="refsPanel"
      :title="t('refs.title')"
      :flush="refs.length > 0 && !refsError"
    >
      <template #status>
        <KestrelUiBadge :variant="refsPill.variant">{{ refsPill.text }}</KestrelUiBadge>
      </template>
      <template v-if="offersRebuild" #actions>
        <KestrelUiButton
          type="button"
          size="sm"
          variant="secondary"
          icon="rotate-cw"
          :loading="refsBusy"
          :aria-disabled="rebuildRuns || undefined"
          :aria-describedby="rebuildRuns ? alertId : undefined"
          @click="rebuildRefs"
          >{{ t('refs.rebuild') }}</KestrelUiButton
        >
      </template>
      <KestrelPauseAlert :id="alertId" :pause="refsPause" :text="refsError" variant="error" @again="refsRetry.reload">
        <div v-if="progress" class="refs__progress">
          <KestrelUiProgress :value="progress.value" :label="t('refs.progressLabel')" :value-text="progress.text" />
          <span aria-hidden="true">{{ progress.text }}</span>
        </div>
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="refsRetry.reloading.value"
            @click="refsRetry.reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelPauseAlert>
      <KestrelUiEmptyState
        v-if="!refsError && !refs.length"
        icon="check"
        :title="emptyText.refsTitle"
        :description="emptyText.refsDesc"
      />
      <KestrelUiTable v-else-if="!refsError" :sticky="false" stack class="refs__table">
        <template #head>
          <th scope="col" class="refs__col-entry">{{ t('refs.colReferrer') }}</th>
          <th scope="col">{{ t('refs.colField') }}</th>
          <th scope="col">{{ t('refs.colTarget') }}</th>
        </template>
        <template #body>
          <tr v-for="(r, i) in refs" :key="i">
            <td>
              <NuxtLink :to="fromLink(r.fromType, r.fromId, r.locale)" class="refs__link">{{
                recordText(r.fromType, r.fromId)
              }}</NuxtLink>
            </td>
            <td>{{ fieldText(r) }}</td>
            <td class="refs__target">{{ targetText(r.toTarget, r.toId) }}</td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiPanel>

    <KestrelUiPanel
      v-if="hasLinks"
      ref="linksPanel"
      :title="t('references.links.title')"
      :flush="links.length > 0 && !linksError"
    >
      <template #status>
        <KestrelUiBadge :variant="linksPill.variant">{{ linksPill.text }}</KestrelUiBadge>
      </template>
      <template v-if="canRebuildLinks" #actions>
        <KestrelUiButton
          type="button"
          size="sm"
          variant="secondary"
          icon="rotate-cw"
          :loading="linksBusy"
          @click="rebuildLinks"
          >{{ t('refs.rebuild') }}</KestrelUiButton
        >
      </template>
      <KestrelUiAlert v-if="linksError" variant="error">
        <KestrelUiMessageLines :text="linksError" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="linksRetry.reloading.value"
            @click="linksRetry.reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
      <KestrelUiEmptyState
        v-else-if="!links.length"
        icon="check"
        :title="emptyText.linksTitle"
        :description="emptyText.linksDesc"
      />
      <KestrelUiTable v-else :sticky="false" stack class="refs__table">
        <template #head>
          <th scope="col" class="refs__col-entry">{{ t('refs.colReferrer') }}</th>
          <th scope="col">{{ t('references.links.colUrl') }}</th>
          <th scope="col">{{ t('references.links.colStatus') }}</th>
        </template>
        <template #body>
          <tr v-for="(l, i) in links" :key="i">
            <td>
              <NuxtLink :to="fromLink(l.fromType, l.fromId, l.locale)" class="refs__link">{{
                recordText(l.fromType, l.fromId)
              }}</NuxtLink>
            </td>
            <td class="refs__target">
              <template v-for="(part, n) in urlParts(l.url)" :key="n">{{ part }}<wbr /></template>
            </td>
            <td>
              <KestrelUiBadge wrap :variant="linkProblem(l).tone">{{ linkProblem(l).text }}</KestrelUiBadge>
            </td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiPanel>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .refs {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden auto;
    flex: 1 1 auto;

    &__col-entry {
      width: 25%;
    }
    &__link {
      color: var(--k-accent);
      text-decoration: none;
    }
    &__target {
      color: var(--k-text-secondary);
    }
    &__progress {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      margin-block-start: var(--k-space-8);
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }
  }
}
</style>
