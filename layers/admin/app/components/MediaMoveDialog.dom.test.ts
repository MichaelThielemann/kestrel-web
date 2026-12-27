import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, ref } from 'vue'
import type { ApiErrorDetails } from '#kestrel-admin/types/api'
import { fakeDeps, unansweredFetchError } from '#kestrel-admin/actions/__fixtures__/fake-deps'
import { useMediaMove, type MovedItem } from '#kestrel-admin/composables/useMediaMove'
import { catalogTranslate } from '#kestrel-admin/i18n/__fixtures__/catalog-translate'
import { en } from '#kestrel-admin/i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import MediaMoveDialog from './MediaMoveDialog.vue'

const file = (id: string, name: string): MovedItem => ({ item: { type: 'file', id }, name })
const folder = (path: string, name: string): MovedItem => ({ item: { type: 'folder', path }, name })
const photos = [
  file('f1', 'harbour.jpg'),
  file('f2', 'market.jpg'),
  file('f3', 'station.jpg'),
  file('f4', 'bridge.jpg'),
]
const refusal = (status: number, code: string, step: string, details?: ApiErrorDetails) =>
  new ApiError(status, 'raw text', code, false, undefined, step, details)
const taken = () => refusal(409, 'CONFLICT', 'media.update', { reason: 'name-taken', field: 'location' })

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
})

async function library(responses: unknown[], links = true) {
  const { deps, calls, toast } = fakeDeps(responses)
  const busy = ref(false)
  const held: { value?: ReturnType<typeof useMediaMove> } = {}
  wrapper = await mountSuspended(
    defineComponent({
      setup() {
        const moving = useMediaMove({
          deps: { ...deps, t: catalogTranslate('en') },
          ops: {
            setBusy: (on) => {
              busy.value = on
            },
            busy: () => busy.value,
            setError: () => {},
          },
          refresh: () => undefined,
          links,
        })
        held.value = moving
        const outcome = computed(() => moving.outcome.value)
        return () =>
          h(MediaMoveDialog, {
            outcome: outcome.value,
            busy: busy.value,
            onRetry: () => {
              void moving.retry()
            },
            onClose: moving.close,
          })
      },
    }),
    { attachTo: document.body },
  )
  return {
    calls,
    toast,
    retry: () => held.value?.retry(),
    again: (more: readonly MovedItem[], dest: string) => held.value?.move(more, dest),
  }
}

async function drop(responses: unknown[], moved: readonly MovedItem[], links = true) {
  const used = await library(responses, links)
  return { ...used, went: await used.again(moved, 'trips/2026') }
}

const dialog = () => document.body.querySelector('[role="dialog"]')
const text = () => (dialog()?.textContent ?? '').replace(/\s+/g, ' ')
const title = () => dialog()?.querySelector('h2')?.textContent
const links = () =>
  [...(dialog()?.querySelectorAll('.bulk-result a') ?? [])].map((link) => [
    link.textContent?.trim(),
    link.getAttribute('href'),
  ])
const buttons = () => [...(dialog()?.querySelectorAll<HTMLButtonElement>('.ui-dialog__footer button') ?? [])]
const headings = () =>
  [...(dialog()?.querySelectorAll('.bulk-result__group') ?? [])].map((group) =>
    [group.querySelector('h3'), ...group.querySelectorAll('a')].map((part) => part?.textContent?.trim()),
  )
const icons = () =>
  [...(dialog()?.querySelectorAll('.ui-reference-list__chip') ?? [])].map((chip) => [
    chip.textContent?.trim(),
    chip.querySelector('.ui-icon')?.getAttribute('data-icon'),
  ])
const buttonNamed = (name: string) => buttons().find((button) => button.textContent?.trim() === name)

describe('what a move from the browser did not get done', () => {
  it('names the refused file with its cause and fix, leads to it and offers no second try', async () => {
    const { calls } = await drop([{}, taken(), {}, {}], photos)

    await vi.waitFor(() => expect(links()).toEqual([['market.jpg', '/admin/media?file=f2']]))
    expect(calls).toHaveLength(4)
    expect(title()).toBe('Move files to “trips/2026”: 1 of 4 with errors')
    expect(text()).toContain(en['reason.media.name-taken'])
    expect(text()).toContain(en['reason.media.name-taken.fix'])
    expect(text()).not.toContain('raw text')
    expect(buttons().map((button) => button.textContent?.trim())).toEqual([en['common.close']])
  })

  it('says how far it got where the right is gone, names the rest and goes on with it', async () => {
    const { calls, toast } = await drop(
      [{}, refusal(500, 'INTERNAL', 'media.update'), refusal(403, 'FORBIDDEN', 'access.requireRight')],
      photos,
    )

    await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2026” halted'))
    expect(text()).toContain('1 done, 2 with errors, 1 not carried out.')
    expect(text()).toContain(en['list.forbidden.fix'])
    expect(text()).toContain(`${en['bulkJob.heading.left']}bridge.jpg`)

    calls.length = 0
    buttonNamed(en['bulkJob.continue'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(calls.map(({ route }) => route.path)).toEqual(['/media/f2', '/media/f3', '/media/f4'])
    expect(toast.success).toHaveBeenCalledWith('4 files moved to “trips/2026”')
  })

  it('sends the file it ended on again with the rest, and not the one that was refused', async () => {
    const { calls } = await drop([taken(), new ApiError(400, 'account.write.signedOut', 'SIGNED_OUT')], photos)

    await vi.waitFor(() =>
      expect(headings()).toEqual([
        [en['bulkJob.heading.retry'], 'market.jpg'],
        [en['list.publishRefusedHeading'], 'harbour.jpg'],
        [en['bulkJob.heading.left'], 'station.jpg', 'bridge.jpg'],
      ]),
    )
    expect(dialog()?.querySelectorAll('.bulk-result .ui-note-line--warning')).toHaveLength(2)
    calls.length = 0
    buttonNamed(en['bulkJob.continue'])?.click()
    await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2026”: 1 of 4 with errors'))
    expect(calls.map(({ route }) => route.path)).toEqual(['/media/f2', '/media/f3', '/media/f4'])
  })

  it('offers a second try for a single file held back for the account', async () => {
    const { calls } = await drop(
      [new ApiError(400, 'account.write.unchecked', 'ACCOUNT_UNCHECKED')],
      photos.slice(0, 1),
    )

    await vi.waitFor(() => expect(buttons()).toHaveLength(2))
    buttons().at(-1)?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(calls.map(({ route }) => route.path)).toEqual(['/media/f1', '/media/f1'])
  })

  it('does not know where a file is after no answer, and closes once a second try got everything done', async () => {
    const { calls, toast } = await drop([{}, unansweredFetchError('0a0b0c0d0e0f')], photos.slice(0, 3))

    await vi.waitFor(() => expect(text()).toContain(en['bulkJob.files.moveUnanswered']))
    expect(text()).toContain(en['bulkJob.files.moveUnknown.fix'])
    buttons().at(-1)?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(calls.map(({ route }) => route.path)).toEqual(['/media/f1', '/media/f2', '/media/f2', '/media/f3'])
    expect(toast.success).toHaveBeenCalledWith('3 files moved to “trips/2026”')
  })

  it('answers with what it moved, also where a failure ended it, and a second try with what went then', async () => {
    const { went, retry } = await drop(
      [{}, unansweredFetchError('0a0b0c0d0e0f')],
      [photos[0] ?? file('f1', ''), photos[1] ?? file('f2', ''), folder('old/summer', 'summer')],
    )

    expect(went).toEqual(['file:f1'])
    await expect(retry()).resolves.toEqual(['file:f2', 'folder:old/summer'])
    await expect(retry()).resolves.toEqual([])
  })

  it('answers with nothing where nothing was moved', async () => {
    expect((await drop([taken()], photos.slice(0, 1))).went).toEqual([])
  })

  it('says of a folder that the target has one by its name', async () => {
    await drop(
      [{}, refusal(409, 'CONFLICT', 'media.renameFolder', { reason: 'exists' })],
      [photos[0] ?? file('f1', ''), folder('old/summer', 'summer')],
    )

    await vi.waitFor(() => expect(title()).toBe('Move to “trips/2026”: 1 of 2 with errors'))
    expect(text()).toContain('summer')
    expect(text()).toContain(en['media.move.folderTaken'])
    expect(text()).toContain(en['media.move.folderTaken.fix'])
  })

  it('shows a folder as one, also where the run did not reach it', async () => {
    await drop(
      [refusal(409, 'CONFLICT', 'media.renameFolder', { reason: 'exists' }), unansweredFetchError('0a0b0c0d0e0f')],
      [folder('old/summer', 'summer'), photos[0] ?? file('f1', ''), folder('old/winter', 'winter')],
    )

    await vi.waitFor(() =>
      expect(icons()).toEqual([
        ['harbour.jpg', 'file-text'],
        ['summer', 'folder'],
        ['winter', 'folder'],
      ]),
    )
  })

  it('leads nowhere from a picker, which the link would close', async () => {
    await drop([taken()], photos.slice(0, 1), false)

    await vi.waitFor(() => expect(text()).toContain('harbour.jpg'))
    expect(links()).toEqual([])
  })

  it('keeps the list of one drop when a later one gets everything done', async () => {
    const { toast, again } = await drop([taken(), {}], photos.slice(0, 1))
    await vi.waitFor(() => expect(text()).toContain('harbour.jpg'))

    await again(photos.slice(1, 2), 'trips/2027')
    await nextTick()
    expect(title()).toBe('Move files to “trips/2026”: 1 of 1 with errors')
    expect(text()).toContain('harbour.jpg')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('shows the lists of two drops one after the other, each with its own second try', async () => {
    const { calls, toast, again } = await drop(
      [refusal(500, 'INTERNAL', 'media.update'), refusal(500, 'INTERNAL', 'media.update'), {}],
      photos.slice(0, 1),
    )
    await again(photos.slice(1, 2), 'trips/2027')
    await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2026”: 1 of 1 with errors'))
    expect(text()).not.toContain('market.jpg')

    buttons().at(-1)?.click()
    await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2027”: 1 of 1 with errors'))
    expect(calls.at(-1)).toMatchObject({ route: { path: '/media/f1' }, body: { folder: 'trips/2026' } })
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('1 file moved to “trips/2026”')
    expect(text()).toContain('market.jpg')
    buttonNamed(en['common.close'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('lets a file go from the list of an earlier drop once a later one has moved it', async () => {
    const { calls, again } = await drop([unansweredFetchError('0a0b0c0d0e0f'), {}, {}, {}], photos.slice(0, 3))
    await vi.waitFor(() => expect(text()).toContain('harbour.jpg'))

    await again([photos[0] ?? file('f1', ''), photos[2] ?? file('f3', '')], 'trips/2027')
    await vi.waitFor(() => expect(text()).not.toContain('harbour.jpg'))
    expect(text()).not.toContain('station.jpg')
    expect(text()).toContain('market.jpg')

    calls.length = 0
    buttons().at(-1)?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(calls).toMatchObject([{ route: { path: '/media/f2' }, body: { folder: 'trips/2026' } }])
  })

  it('closes the list of an earlier drop once later ones have moved all of it', async () => {
    const { calls, toast, again, retry } = await drop([unansweredFetchError('0a0b0c0d0e0f'), {}], photos.slice(0, 1))
    await vi.waitFor(() => expect(text()).toContain('harbour.jpg'))

    await again(photos.slice(0, 1), 'trips/2027')
    await vi.waitFor(() => expect(dialog()).toBeNull())
    await expect(retry()).resolves.toEqual([])
    expect(calls).toHaveLength(2)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('keeps a file in the list of the later drop when the second try of the earlier one moves it', async () => {
    const { again, retry } = await drop(
      [unansweredFetchError('0a0b0c0d0e0f'), unansweredFetchError('1a1b1c1d1e1f'), {}],
      photos.slice(0, 1),
    )
    await again(photos.slice(0, 1), 'trips/2027')

    await expect(retry()).resolves.toEqual(['file:f1'])
    await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2027”: 1 of 1 with errors'))
    expect(text()).toContain('harbour.jpg')
  })

  describe('of two drops that run at the same time', () => {
    const harbour = photos.slice(0, 1)
    const refused = () => refusal(500, 'INTERNAL', 'media.update')

    it('keeps the list of the later drop when the earlier one moves the file after it', async () => {
      const early = Promise.withResolvers<unknown>()
      const { again } = await library([early.promise, refused()])
      const first = again(harbour, 'trips/2026')
      await again(harbour, 'trips/2027')
      early.resolve({})
      await first

      await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2027”: 1 of 1 with errors'))
    })

    it('lists nothing of the earlier drop that the later one has moved already', async () => {
      const early = Promise.withResolvers<unknown>()
      const { again, retry } = await library([early.promise, {}])
      const first = again(harbour, 'trips/2026')
      await again(harbour, 'trips/2027')
      early.reject(unansweredFetchError('0a0b0c0d0e0f'))
      await first

      await nextTick()
      expect(dialog()).toBeNull()
      await expect(retry()).resolves.toEqual([])
    })

    it('shows the earlier drop first, whichever ends first', async () => {
      const early = Promise.withResolvers<unknown>()
      const { again } = await library([early.promise, refused()])
      const first = again(harbour, 'trips/2026')
      await again(photos.slice(1, 2), 'trips/2027')
      early.reject(refused())
      await first

      await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2026”: 1 of 1 with errors'))
      buttonNamed(en['common.close'])?.click()
      await vi.waitFor(() => expect(title()).toBe('Move files to “trips/2027”: 1 of 1 with errors'))
    })

    it('lists a drop once whose second try runs while a later one moves a file of it', async () => {
      const second = Promise.withResolvers<unknown>()
      const { again, retry } = await drop(
        [unansweredFetchError('0a0b0c0d0e0f'), second.promise, {}],
        photos.slice(0, 2),
      )
      const tried = retry()
      await again(photos.slice(1, 2), 'trips/2027')
      second.reject(unansweredFetchError('1a1b1c1d1e1f'))
      await tried

      await vi.waitFor(() => expect(text()).toContain('harbour.jpg'))
      expect(text()).not.toContain('market.jpg')
      buttonNamed(en['common.close'])?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
    })
  })

  it('leaves a move another account refused outright to the dialog that says so', async () => {
    const { calls } = await drop([new ApiError(400, 'account.write.changed', 'ACCOUNT_CHANGED')], photos)

    expect(calls).toHaveLength(1)
    expect(dialog()).toBeNull()
  })

  it('says that another account signed in once a file was moved, not that nothing was saved', async () => {
    await drop([{}, new ApiError(400, 'account.write.changed', 'ACCOUNT_CHANGED')], photos)

    await vi.waitFor(() => expect(text()).toContain(en['account.write.changedPartial']))
  })
})
