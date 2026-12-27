import type { Ref } from 'vue'
import type { CollectionTrashItem, MediaTrashItem } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { TrashRestoreOutcome } from '../actions/collectionTrash'
import { restoreItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import type { TrashListRow } from '../utils/collection-trash'
import { humanizeFieldName } from '../utils/humanize'
import { readPages } from '../utils/list-reader'
import { resolveLocalized } from '../utils/localized'
import { restoreMessages } from '../utils/media-removal'
import { readReferrers, type ReferrersRead } from '../utils/references'
import { languageName } from '../utils/stale-messages'
import { leftInTrash } from '../utils/trash-more'
import { findCollection } from '../utils/collections'
import { routeFrom } from '../utils/capabilities'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

const SCANNED = 1000

/** What a restore left in the trash, named for the dialog that offers it: `restorable` are the rows this account may bring back. */
export interface TrashMore {
  translations: TrashListRow[]
  files: TrashListRow[]
  gone: number
  places: string
  restorable: { translations: string[], files: string[] }
}

/** Reads and restores what the rows of a collection's trash do not show by themselves: rows on other pages, what uses the deleted entries, and what else belongs to a restored one. */
export function useTrashFollowUp(collection: Ref<string>, fields: Ref<Record<string, SerializedField> | undefined> | undefined, nameOf: (id: string) => string) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { schema } = useSchema()
  const deps = useActionDeps()
  const toasts = useToast()
  const { t, lang } = useT()
  const { formatDate } = useAdminFormat()

  async function rowsOf(ids: readonly string[], listed: readonly CollectionTrashItem[]): Promise<CollectionTrashItem[]> {
    const wanted = new Set(ids)
    const here = listed.filter((item) => wanted.has(item.id))
    if (here.length === wanted.size) return here
    const read = await readPages<CollectionTrashItem>(api, {
      route: capabilities.verbRoute(collection.value, 'trash'), maxLimit: capabilities.verbMaxLimit(collection.value, 'trash'), query: {}, most: SCANNED,
      enough: (items) => items.filter((item) => wanted.has(item.id)).length === wanted.size,
    })
    return read === null ? here : read.rows.filter((item) => wanted.has(item.id))
  }

  async function usesOf(items: readonly CollectionTrashItem[]): Promise<ReadonlyMap<string, ReferrersRead> | null> {
    const many = findCollection(schema.value, collection.value)?.capabilities?.referrersMany
    if (many === undefined) return null
    try {
      return await readReferrers(api, routeFrom(many), [...new Set(items.filter((item) => item.kind === 'document').map((item) => item.documentId))])
    } catch {
      return null
    }
  }

  const tracksUse = () => findCollection(schema.value, collection.value)?.capabilities?.referrersMany !== undefined

  async function fileNames(ids: readonly string[]): Promise<Map<string, MediaTrashItem>> {
    if (ids.length === 0 || !capabilities.has('listMediaTrash')) return new Map()
    const wanted = new Set(ids)
    try {
      const read = await readPages<MediaTrashItem>(api, {
        route: capabilities.route('listMediaTrash'), maxLimit: capabilities.maxLimit('listMediaTrash'), query: {}, most: SCANNED,
        enough: (items) => items.filter((item) => wanted.has(item.id)).length === wanted.size,
      })
      return new Map((read?.rows ?? []).filter((item) => wanted.has(item.id)).map((item) => [item.id, item]))
    } catch {
      return new Map()
    }
  }

  async function moreOf(outcomes: readonly TrashRestoreOutcome[]): Promise<TrashMore | null> {
    const left = leftInTrash(outcomes)
    if (left === null) return null
    const files = await fileNames(left.files)
    const until = (at: number) => t('trash.more.until', { date: formatDate(at) })
    return {
      translations: left.translations.map(({ id, locale, expiresAt, of }) => ({ id, name: `${nameOf(of)} (${languageName(lang.value, locale)})`, meta: until(expiresAt) })),
      files: left.files.map((id) => {
        const item = files.get(id)
        return { id, name: item?.filename ?? t('media.trash.unnamedFile'), ...(item === undefined ? {} : { meta: until(item.expiresAt) }) }
      }),
      gone: left.gone,
      places: left.fields.map((name) => resolveLocalized(fields?.value?.[name]?.label, lang.value) ?? humanizeFieldName(name)).join(', '),
      restorable: {
        translations: capabilities.hasVerb(collection.value, 'restoreTranslationFromTrash') ? left.translations.map(({ id }) => id) : [],
        files: capabilities.has('restoreMedia') ? left.files : [],
      },
    }
  }

  async function restoreFiles({ files, restorable }: TrashMore): Promise<void> {
    if (restorable.files.length === 0) return
    const reported: { report?: BulkReport } = {}
    const r = await runAction(restoreItems, { deps, ids: restorable.files, report: (report) => { reported.report = report } })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (report === undefined) return
    const names = new Map(files.map(({ id, name }) => [id, name]))
    for (const { type, message, timeout } of restoreMessages(t, report, (id) => names.get(id) ?? id)) toasts[type](message, timeout)
  }

  return { rowsOf, usesOf, tracksUse, moreOf, restoreFiles }
}
