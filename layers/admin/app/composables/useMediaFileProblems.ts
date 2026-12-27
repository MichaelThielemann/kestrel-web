import { computed, type Ref } from 'vue'
import { matchesMediaAccept, mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { MEDIA_TARGET } from '#kestrel-core/held-references'
import type { MediaItem } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'
import { mediaTypeFieldText } from '#kestrel-admin/utils/media-type-text'
import { missingFieldText } from '#kestrel-admin/utils/refusal-lines'
import { causeAndFix, pluralRule, validationParts } from '#kestrel-admin/utils/validation-text'

type Held = { id: string; item: MediaItem | null }

export interface UseMediaFileProblemsOptions {
  /** The files the field holds, `item` once it is known. */
  files: Readonly<Ref<readonly Held[]>>
  /** The ids of files whose lookup is not answered yet. */
  pending: Readonly<Ref<ReadonlySet<string>>>
  /** The ids of files that do not exist any more. */
  absent: Readonly<Ref<ReadonlySet<string>>>
  /** The names of files in the trash by id. */
  trashed: Readonly<Ref<Readonly<Record<string, string>>>>
  accept: () => MediaAccept
  multiple: () => boolean
  viewOnly: () => boolean
  /** What the form says is wrong with the field. */
  error: () => string | null | undefined
}

/** What is wrong with each file a media field holds: its text, the warning of the field and the mark of its row. */
export function useMediaFileProblems(opts: UseMediaFileProblemsOptions) {
  const { t, lang } = useT()

  const refusals = computed<Record<string, string>>(() => {
    const patterns = mediaAcceptPatterns(opts.accept())
    return Object.fromEntries(
      opts.files.value.flatMap(({ id, item }) =>
        item === null || matchesMediaAccept(item.contentType, patterns)
          ? []
          : [[id, mediaTypeFieldText(t, patterns ?? [], item.contentType)]],
      ),
    )
  })
  const typeWarning = computed(() =>
    opts.viewOnly()
      ? undefined
      : opts.files.value.map(({ id }) => refusals.value[id]).find((text) => text !== undefined),
  )
  const missingWarning = computed(() => {
    const n = opts.files.value.filter(({ id }) => opts.absent.value.has(id)).length
    if (n === 0 || opts.viewOnly()) return undefined
    if (!opts.multiple()) return missingFieldText(t, [MEDIA_TARGET])
    const rule = pluralRule(lang.value, n)
    return causeAndFix(t, t(`field.media.missingInList_${rule}`, { n }), t(`field.media.missingInList.fix_${rule}`))
  })

  const marks = computed<Record<string, 'error' | 'warning'>>(() =>
    opts.viewOnly()
      ? {}
      : Object.fromEntries(
          opts.files.value.flatMap(({ id }) => {
            const text =
              refusals.value[id] ?? (opts.absent.value.has(id) ? missingFieldText(t, [MEDIA_TARGET]) : undefined)
            return text === undefined
              ? []
              : [[id, opts.error()?.includes(validationParts(t, text).cause) ? 'error' : 'warning']]
          }),
        ),
  )
  const refusedWhole = computed(() => !!opts.error() && !Object.values(marks.value).includes('error'))

  function problemOf({ id, item }: Held): string | undefined {
    if (item === null && opts.pending.value.has(id)) return undefined
    if (item === null)
      return opts.absent.value.has(id)
        ? missingFieldText(t, [MEDIA_TARGET])
        : t(opts.trashed.value[id] === undefined ? 'field.media.notFound' : 'field.media.trashed')
    return (
      refusals.value[id] ??
      (item.contentType.startsWith('image/') && !(item.alt ?? '').trim() ? t('media.altMissing') : undefined)
    )
  }

  return { refusals, typeWarning, missingWarning, marks, refusedWhole, problemOf }
}
