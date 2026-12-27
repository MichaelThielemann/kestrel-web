import { inject, onScopeDispose, provide, ref, watch, type InjectionKey, type Ref } from 'vue'
import { findCollection } from '../utils/collections'
import { collectionLabel, referrerKey, referrerLabel, type RecordRef } from '../utils/referrer-label'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'

interface Loaded {
  label: string
  withCollection: boolean
  doc: Record<string, unknown> | null
  canOpen: boolean
  gone: boolean
}

const refusedOrGone = (e: unknown): boolean => e instanceof ApiError && (e.status === 403 || e.status === 404)

const PARALLEL_READS = 6
const READ_LIMIT_MS = 8_000

type ReadQueue = (read: () => Promise<void>) => void
const SHARED: InjectionKey<ReadQueue> = Symbol('referrer reads')

function readQueue(): ReadQueue {
  const waiting: (() => Promise<void>)[] = []
  let running = 0
  function next(): void {
    while (running < PARALLEL_READS) {
      const read = waiting.shift()
      if (read === undefined) return
      running += 1
      void read().finally(() => {
        running -= 1
        next()
      })
    }
  }
  return (read) => {
    waiting.push(read)
    next()
  }
}

/** Lets all lists of referrers below the calling component share the six reads at a time that each has on its own otherwise, together with those a component above it lets share them. */
export function shareReferrerReads(): void {
  provide(SHARED, inject(SHARED, undefined) ?? readQueue())
}

/**
 * The names the records of `refs` are shown under: the collection's name until the title has loaded, and for a single
 * document throughout. Each record is read once while the component is there, at most six at a time; the reads end with
 * the component, and one without an answer after eight seconds counts as failed. A read is a background request where
 * `inBackground` holds when its record is added. `isLoading` holds until the read of a record is over. `canOpen` is
 * `false` until then, for a record of a collection the account is not served or may not read, and for one the server
 * refused or does not have; after a read that failed otherwise it is `true`. `isGone` holds for one the server does not
 * have.
 */
export function useReferrerLabels(refs: Ref<RecordRef[]>, inBackground: () => boolean = () => false) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const { collections } = useCollections()
  const { t, lang } = useT()
  const loaded = ref<Record<string, Loaded>>({})
  const asked = new Set<string>()
  const enqueue = inject(SHARED, undefined) ?? readQueue()
  const running = new Map<AbortController, ReturnType<typeof setTimeout>>()
  let gone = false

  const collectionOf = (r: RecordRef) => collections.value.find((c) => c.name === r.type)
  const collectionName = (r: RecordRef) => collectionLabel(collectionOf(r), r.type, lang.value)
  const isSingle = (r: RecordRef) => collectionOf(r)?.mode === 'single'
  const isRead = (r: RecordRef) => !isSingle(r) && capabilities.hasVerb(r.type, 'readAny')

  function settle(r: RecordRef, doc: Record<string, unknown> | null, canOpen: boolean, notThere = false): void {
    const single = isSingle(r)
    const label = referrerLabel(r, doc, findCollection(schema.value, r.type)?.fields, {
      single,
      label: collectionName(r),
      untitled: t('common.untitled'),
    })
    loaded.value = {
      ...loaded.value,
      [referrerKey(r)]: { label, withCollection: !single && doc !== null, doc, canOpen, gone: notThere },
    }
  }

  function end(controller: AbortController): void {
    clearTimeout(running.get(controller))
    running.delete(controller)
    controller.abort()
  }

  async function read(r: RecordRef, background: boolean): Promise<void> {
    const controller = new AbortController()
    const late = new Promise<never>((_, reject) => {
      running.set(
        controller,
        setTimeout(() => reject(new Error(`no answer within ${READ_LIMIT_MS} ms`)), READ_LIMIT_MS),
      )
    })
    try {
      const query = r.locale === undefined ? {} : { query: { locale: r.locale } }
      const answer = api<Record<string, unknown>>(capabilities.verbRoute(r.type, 'readAny', { id: r.id }), {
        ...query,
        background,
        signal: controller.signal,
      })
      settle(r, await Promise.race([answer, late]), true)
    } catch (e) {
      if (gone) return
      const refused = refusedOrGone(e)
      if (!refused) console.error(`useReferrerLabels: could not load ${referrerKey(r)}`, e)
      settle(r, null, !refused, e instanceof ApiError && e.status === 404)
    } finally {
      end(controller)
    }
  }

  watch(
    refs,
    (list) => {
      for (const record of list) {
        if (asked.has(referrerKey(record))) continue
        asked.add(referrerKey(record))
        if (!isRead(record)) {
          settle(record, null, isSingle(record))
          continue
        }
        const background = inBackground()
        enqueue(() => (gone ? Promise.resolve() : read(record, background)))
      }
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    gone = true
    for (const controller of [...running.keys()]) end(controller)
  })

  const labelOf = (r: RecordRef) => loaded.value[referrerKey(r)]?.label ?? collectionName(r)

  const displayOf = (r: RecordRef) =>
    loaded.value[referrerKey(r)]?.withCollection === true ? `${collectionName(r)} · ${labelOf(r)}` : labelOf(r)

  const docOf = (r: RecordRef) => loaded.value[referrerKey(r)]?.doc ?? null
  const isLoading = (r: RecordRef) => isRead(r) && loaded.value[referrerKey(r)] === undefined
  const canOpen = (r: RecordRef) => loaded.value[referrerKey(r)]?.canOpen === true
  const isGone = (r: RecordRef) => loaded.value[referrerKey(r)]?.gone === true
  return { labelOf, displayOf, docOf, isLoading, canOpen, isGone }
}
