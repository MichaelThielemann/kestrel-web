import { computed } from 'vue'
import { startsFromList } from '../utils/bulk-jobs'
import { formatCount } from '../utils/count-format'
import { countMessage } from '../utils/count-message'
import { readField } from '../utils/entry-field'
import { largestPerPage } from '../utils/kestrel/list-limits'
import type { ListedEntry } from '../utils/listed-entry'
import { readListEntries, type ListVerb } from '../utils/list-reader'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useSelectAll } from '#kestrel-admin/composables/useSelectAll'
import { tooManyHits } from '#kestrel-admin/composables/useSelectionBar'
import { useT } from '#kestrel-admin/composables/useT'

type Row = Record<string, unknown>

const byName = new Intl.Collator([], { numeric: true, sensitivity: 'base' })

interface ListSelectAllOptions {
  collection: () => string
  locale: () => string | undefined
  verb: () => ListVerb
  titleKey: () => string | undefined
  describe: (row: Row, otherName?: unknown) => ListedEntry
  total: () => number
  shown: () => number
  paged: () => boolean
  maxLimit: () => number | undefined
  selection: {
    selected: ReadonlySet<string>
    elsewhere: Readonly<{ value: number }>
    choose: (entries: ReadonlyMap<string, ListedEntry>) => void
  }
}

/** Chooses every entry of a collection's list, see `useSelectAll`, with its name in the language of the list or, where it has none, in the primary one. */
export function useListSelectAll(opts: ListSelectAllOptions): ReturnType<typeof useSelectAll> {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const jobs = useBulkJobs()
  const { primary } = useContentLocales()
  const { schema } = useSchema()
  const { t, lang } = useT()

  const startable = computed(() =>
    jobs.available.value ? schema.value?.collections.find((c) => c.name === opts.collection()) : undefined,
  )

  async function namesOf(rows: readonly Row[]): Promise<ReadonlyMap<string, unknown>> {
    const locale = opts.locale()
    const field = opts.titleKey() ?? 'title'
    if (!locale || locale === primary.value) return new Map()
    const ids = rows.filter((row) => row[field] == null).map((row) => String(row.id))
    return readField(
      { api, capabilities },
      {
        collection: opts.collection(),
        field,
        locale: primary.value,
        ids,
        entries: opts.verb() === 'listAll' ? opts.total() : undefined,
      },
    )
  }

  return useSelectAll<ListedEntry>({
    most: () =>
      startable.value !== undefined && startsFromList(startable.value) ? schema.value?.bulkMaxEntries : undefined,
    mostHere: () => largestPerPage(opts.maxLimit()),
    runsHere: (action) =>
      startable.value === undefined ||
      (typeof action === 'string' ? startable.value.bulk?.[action] : action.bulk) === undefined,
    total: opts.total,
    shown: opts.shown,
    paged: opts.paged,
    chosen: () => opts.selection.selected,
    elsewhere: () => opts.selection.elsewhere.value,
    choose: opts.selection.choose,
    chosenText: () => countMessage(t, 'selection.count', opts.selection.selected.size),
    changedText: (n, total) => ({
      message: t('reason.listSelection.hits-changed', { n, total }),
      fix: t('reason.listSelection.hits-changed.fix', {
        button: t('list.selectAllHits', { n: formatCount(total, lang.value) }),
      }),
    }),
    tooManyText: (tooMany) => tooManyHits(t, lang.value, 'listSelection', tooMany).message,
    unreadText: (n) => countMessage(t, 'reason.listSelection.read-failed', n),
    async read(reading) {
      const verb = opts.verb()
      const all = await readListEntries(
        { api, capabilities },
        { collection: opts.collection(), verb, sort: 'id', locale: opts.locale() || undefined, ...reading },
      )
      if (all === null) return null
      const names = await namesOf(all.rows)
      const rows = all.rows.map((row) => [String(row.id), opts.describe(row, names.get(String(row.id)))] as const)
      return {
        rows: rows.sort(([, a], [, b]) => byName.compare(a.name ?? '', b.name ?? '')),
        total: all.total,
        missing: all.rows.length < all.total && (all.moved || verb === 'listAll'),
      }
    },
  })
}
