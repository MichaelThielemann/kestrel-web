/** Sets the document title of the current admin view; the admin layout appends the product name. */
export function useAdminTitle(title: () => string | undefined): void {
  useHead({ title: () => title() || undefined })
}
