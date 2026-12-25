import type { RouteLocationNormalized } from 'vue-router'

/**
 * Whether an update of the current route takes the content of a page away. Only the media library stays when the
 * query changes, as long as the trash does not take its place.
 */
export function leavesContent(to: RouteLocationNormalized, from: RouteLocationNormalized): boolean {
  return to.path !== from.path || from.path !== '/admin/media' || to.query.trash === '1'
}
