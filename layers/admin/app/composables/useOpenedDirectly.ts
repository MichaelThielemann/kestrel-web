/**
 * Whether the page is the first one of the visit. Nothing is on screen yet then, so the page shows its frame and a
 * loading line while its data is on the way; a page opened from another one keeps that one on screen until its data is
 * there. Read it in the setup before the first `await`.
 */
export function useOpenedDirectly(): boolean {
  return useNuxtApp().isHydrating === true
}
