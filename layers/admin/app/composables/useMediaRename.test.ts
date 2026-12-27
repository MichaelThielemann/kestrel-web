import { effectScope, nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { MediaItem } from '#kestrel-admin/types/api'
import { fakeDeps } from '../actions/__fixtures__/fake-deps'
import type { LibraryItem } from '../utils/library'
import { useMediaRename } from './useMediaRename'

const file = (id: string): LibraryItem => ({
  type: 'file',
  file: boundaryCast<MediaItem>({ id, filename: 'old.png', folder: '' }, 'json'),
})

it('names the file whose name the dialog corrected, and closes that message once the same name is edited again', async () => {
  const { deps, toast } = fakeDeps(Array.from({ length: 3 }, () => ({ id: 'a', filename: 'new.png' })))
  let toasts = 0
  toast.info.mockImplementation(() => ++toasts)
  const dismiss = vi.fn()
  const editedFile = ref<string | null>(null)
  const scope = effectScope()
  const rename = scope.run(() =>
    useMediaRename({
      deps: { ...deps, toast: { ...deps.toast, dismiss } },
      ops: { busy: () => false, setBusy: () => {} },
      refresh: () => Promise.resolve(),
      canRename: () => true,
      editedFile: () => editedFile.value,
    }),
  )!
  const confirm = async (item: LibraryItem) => {
    rename.openRename(item)
    await rename.onConfirmRename('new.png', 'Spaces removed.')
  }

  await confirm(file('a'))
  expect(toast.info).toHaveBeenCalledWith(
    {
      message: 'corrections.lead',
      lines: ['corrections.placeNamed:{"label":"mediaDetail.name","name":"new.png"}: Spaces removed.'],
    },
    0,
  )
  rename.openRename(file('b'))
  editedFile.value = 'b'
  await nextTick()
  expect(dismiss).not.toHaveBeenCalled()
  editedFile.value = 'a'
  await nextTick()
  expect(dismiss.mock.calls).toEqual([[1]])

  await confirm(file('a'))
  rename.openRename(file('a'))
  expect(dismiss.mock.calls).toEqual([[1], [2]])
  scope.stop()
})
