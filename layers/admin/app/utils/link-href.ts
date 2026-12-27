import type { LinkValue } from '#kestrel-admin/types/kestrel'
import { mailtoHref, safeLinkUrl, telHref } from '#kestrel-core/app/utils/link-url'

export function linkHref(link: LinkValue | null): string | null {
  if (!link) return null
  switch (link.type) {
    case 'internal':
      return `/admin/${link.collection}/${link.id}`
    case 'external':
      return safeLinkUrl(link.url)
    case 'email':
      return mailtoHref(link.email)
    case 'tel':
      return telHref(link.tel)
  }
}
