import { computed, onMounted } from 'vue'
import { isApplePlatform } from '../utils/admin-search'
import { useT } from '#kestrel-admin/composables/useT'

/** Whether the admin search is open; the header trigger, the keyboard shortcut and the dialog share it. */
export function useAdminSearch() {
  const open = useState<boolean>('kestrel-admin-search-open', () => false)
  return {
    open,
    show: () => {
      open.value = true
    },
    hide: () => {
      open.value = false
    },
    toggle: () => {
      open.value = !open.value
    },
  }
}

/** The shortcut as the platform writes it, with only its own modifier, and the `aria-keyshortcuts` value for it. */
export function useSearchKey() {
  const { t } = useT()
  const apple = useState<boolean>('kestrel-admin-search-apple', () => false)
  onMounted(() => {
    apple.value = isApplePlatform()
  })
  return {
    keys: computed(() => t(apple.value ? 'search.keyMeta' : 'search.keyCtrl')),
    shortcut: computed(() => (apple.value ? 'Meta+K' : 'Control+K')),
  }
}
