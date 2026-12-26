import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { mailtoHref, safeLinkUrl, telHref } from '#kestrel-core/app/utils/link-url'

export interface ResolvableLink {
  type: string
  path?: string
  broken?: boolean
  url?: string
  email?: string
  tel?: string
  hash?: string
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

export function linkHrefOf(value: ResolvableLink | null | undefined): string | null {
  if (!value) return null
  const [url, email, tel, hash] = [value.url, value.email, value.tel, value.hash].map(textOf)
  switch (value.type) {
    case 'internal':
      if (value.broken) return null
      if (!value.path) return '#'
      if (!textOf(value.path).startsWith('/')) return null
      return hash ? `${value.path}#${hash}` : value.path
    case 'external':
      return url ? safeLinkUrl(url) : null
    case 'email':
      return email ? mailtoHref(email) : null
    case 'tel':
      return tel ? telHref(tel) : null
    default:
      return null
  }
}

export function useLinkHref(link: MaybeRefOrGetter<ResolvableLink | null | undefined>) {
  return computed(() => linkHrefOf(toValue(link)))
}
