/** Whether every entry of a menu is disabled, so that its trigger is disabled too. */
export function nothingToChoose(items: readonly { disabled?: boolean }[] | undefined): boolean {
  return items?.every((item) => item.disabled === true) ?? false
}
