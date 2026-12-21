/** Whether the admin search is open; the header trigger, the keyboard shortcut and the dialog share it. */
export function useAdminSearch() {
  const open = useState<boolean>('kestrel-admin-search-open', () => false)
  return {
    open,
    show: () => { open.value = true },
    hide: () => { open.value = false },
    toggle: () => { open.value = !open.value },
  }
}
