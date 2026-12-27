import { computed, type Ref } from 'vue'
import { useMediaQuery } from '#kestrel-admin/composables/useMediaQuery'

interface PathSource {
  folder: Ref<string>
  folders: Ref<string[]>
  foldersAvailable: Ref<boolean>
  error: () => boolean
  trashCount: () => number | null
  navigate: (path: string) => void
}

/** What the folder path of the library shows, whether a phone puts it beside the folder choice, and where the trash of the open folder is. */
export function useMediaPathPlacement(source: PathSource) {
  const phone = useMediaQuery('(max-width: 40rem)')
  const trashEntry = computed(
    () => `/admin/media?trash=1${source.folder.value ? `&folder=${encodeURIComponent(source.folder.value)}` : ''}`,
  )
  const besideFolders = computed(() => phone.value && source.foldersAvailable.value)
  const pathProps = computed(() => ({
    folder: source.folder.value,
    folders: source.folders.value,
    disabled: source.error(),
    onNavigate: source.navigate,
    trashTo: trashEntry.value,
    trashCount: source.trashCount(),
  }))
  return { besideFolders, pathProps, trashEntry }
}
