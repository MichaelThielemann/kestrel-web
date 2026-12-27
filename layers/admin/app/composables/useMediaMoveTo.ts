import { computed, ref, shallowRef, type ComputedRef, type Ref } from 'vue'
import type { ActionDeps, BusyPort, RefreshPort } from '#kestrel-admin/actions/types'
import type { StartFailure } from '#kestrel-admin/composables/useBulkStart'
import { useMediaJobs } from '#kestrel-admin/composables/useMediaJobs'
import { useMediaMove, type MovedItem } from '#kestrel-admin/composables/useMediaMove'
import { doneText } from '../utils/bulk-outcome'
import type { FailureParts } from '../utils/display-text'
import type { FieldOption } from '../utils/field-component'
import { folderOrigin, type LibraryItem } from '../utils/library'
import type { MediaTarget } from '../utils/media-capabilities'
import { filesElsewhere } from '../utils/media-facts'
import { foldersInTheWay, goesTo, moveTargets } from '../utils/media-move-targets'
import { itemCountLabel } from '../utils/media-removal'
import { formatCount } from '../utils/count-format'
import { toOpItem } from '../utils/ops'
import { pluralRule } from '../utils/validation-text'
import type { MediaSelection } from './useMediaSelection'
import { useT } from '#kestrel-admin/composables/useT'

/** What the dialog that asks for the target folder shows. */
export interface MoveQuestion {
  title: string
  /** The one file or folder the title names. */
  name?: string
  /** The folders something would move to, by a value that is never empty. */
  options: FieldOption[]
  facts: string[]
  /** There is no folder to move to. */
  nowhere?: FailureParts
  button: string
  /** Why the button cannot be used. */
  reason?: string
}

export interface UseMediaMoveToOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  selection: MediaSelection
  /** Every folder of the library. */
  folders: () => readonly string[]
  canMoveTargets: (targets: readonly MediaTarget[]) => boolean
}

const valueOf = (folder: string) => `/${folder}`
const isFile = (item: LibraryItem) => item.type === 'file'

/** Moves files and folders of the library: many files as a job of the server, else from the browser. `ask` opens a dialog for the target folder; a drop names it and moves at once, unless it takes along files the library does not show, which opens the same dialog. What was moved leaves the selection of the library; a picker keeps its picks. */
export function useMediaMoveTo({ deps, ops, refresh, selection, folders, canMoveTargets }: UseMediaMoveToOptions): {
  drop: (items: readonly LibraryItem[], dest: string) => void
  ask: (items: readonly LibraryItem[], dest?: string) => void
  confirm: () => Promise<void>
  close: () => void
  question: ComputedRef<MoveQuestion | null>
  target: Ref<string | null>
  startFailure: Ref<StartFailure | null>
  moving: ReturnType<typeof useMediaMove>
} {
  const { t, lang } = useT()
  const jobs = useMediaJobs()
  const inLibrary = selection.mode === 'library'
  const browser = useMediaMove({ deps, ops, refresh, links: inLibrary })
  const asked = shallowRef<{ items: readonly LibraryItem[]; elsewhere: number } | null>(null)
  const target = ref<string | null>(null)

  function release(keys: string[]): string[] {
    if (inLibrary)
      selection.forget(keys.filter((key) => key.startsWith('file:')).map((key) => key.slice('file:'.length)))
    return keys
  }

  const moving = { ...browser, retry: async () => release(await browser.retry()) }

  const named = (item: LibraryItem): MovedItem => ({
    item: toOpItem(item),
    name: item.type === 'folder' ? item.folder.name : item.file.filename,
  })

  async function send(items: readonly LibraryItem[], dest: string): Promise<{ started: boolean; moved: string[] }> {
    const files = items.flatMap((item) => (item.type === 'file' ? [item.file] : []))
    const job = jobs.move(files, dest)
    if (job === null) return { started: true, moved: release(await browser.move(items.map(named), dest)) }
    ops.setBusy(true)
    if (!(await job.finally(() => ops.setBusy(false)))) return { started: false, moved: [] }
    if (inLibrary) selection.clear()
    const rest = items.filter((item) => !isFile(item))
    if (rest.length > 0) await browser.move(rest.map(named), dest)
    return { started: true, moved: [] }
  }

  const hidden = (items: readonly LibraryItem[]) => {
    const elsewhere = new Set(selection.filesElsewhere.value.map(({ id }) => id))
    return items.filter((item) => item.type === 'file' && elsewhere.has(item.file.id)).length
  }

  function ask(items: readonly LibraryItem[], dest?: string) {
    if (items.length === 0 || ops.busy() || !canMoveTargets(items)) return
    jobs.failure.value = null
    asked.value = { items, elsewhere: hidden(items) }
    target.value = dest !== undefined && moveTargets(items, folders()).includes(dest) ? valueOf(dest) : null
  }

  function drop(items: readonly LibraryItem[], dest: string) {
    if (!canMoveTargets(items)) return
    if (hidden(items) > 0) {
      ask(items, dest)
      return
    }
    void send(items, dest).then(({ started }) => {
      const failure = jobs.failure.value
      if (!started && failure !== null)
        (failure.refused ? (deps.toast.warning ?? deps.toast.error) : deps.toast.error)(failure.text)
    })
  }

  const going = computed(() => {
    const dest = target.value?.slice(1)
    return dest === undefined
      ? (asked.value?.items ?? [])
      : (asked.value?.items ?? []).filter((item) => goesTo(item, dest))
  })
  const label = (items: readonly LibraryItem[]) =>
    itemCountLabel(t, items.filter(isFile).length, items.filter((item) => !isFile(item)).length)

  const question = computed((): MoveQuestion | null => {
    if (asked.value === null) return null
    const { items, elsewhere } = asked.value
    const options = moveTargets(items, folders()).map((folder) => ({
      value: valueOf(folder),
      label: folderOrigin(folder, t('media.topLevel')),
    }))
    const files = items.filter(isFile).length
    const there = files - going.value.filter(isFile).length
    const [only] = items
    const name = items.length === 1 && only !== undefined ? named(only).name : undefined
    const nowhere =
      options.length > 0
        ? undefined
        : foldersInTheWay(items, folders())
          ? { message: t('media.moveTo.allChosen'), fix: t('media.moveTo.allChosen.fix') }
          : { message: t('media.moveTo.noFolder'), fix: t('media.moveTo.noFolder.fix') }
    return {
      title:
        name === undefined ? t('media.moveTo.title', { what: label(items) }) : t('media.moveTo.titleNamed', { name }),
      ...(name === undefined ? {} : { name }),
      options,
      facts: [
        ...filesElsewhere(t, lang.value, elsewhere, files),
        ...(there === 0
          ? []
          : [t(`media.moveTo.there_${pluralRule(lang.value, there)}`, { n: formatCount(there, lang.value) })]),
        ...(nowhere === undefined && jobs.staysInTab('move', going.value.filter(isFile).length)
          ? [t('list.runsInTab')]
          : []),
      ],
      ...(nowhere === undefined ? {} : { nowhere }),
      button: items.length === 1 ? t('media.selection.move') : t('media.moveTo.title', { what: label(going.value) }),
      ...(target.value === null ? { reason: nowhere?.message ?? t('media.moveTo.noTarget') } : {}),
    }
  })

  function close() {
    asked.value = null
    target.value = null
  }

  async function confirm() {
    const dest = target.value?.slice(1)
    const items = going.value
    if (dest === undefined || items.length === 0 || ops.busy()) return
    const { started, moved } = await send(items, dest)
    if (!started) return
    close()
    if (moved.length < items.length) return
    const verb = items.every(isFile)
      ? { kind: 'move' as const, folder: dest }
      : { kind: 'step' as const, label: t('media.move.into', { folder: dest === '' ? t('media.topLevel') : dest }) }
    deps.toast.success(doneText(t, verb, moved.length))
  }

  return { drop, ask, confirm, close, question, target, startFailure: jobs.failure, moving }
}
