// eslint-disable-next-line no-restricted-syntax -- the auto-import scan follows a re-export only by a relative path
export * from '../../../core/app/types/kestrel'

export interface SeoMeta {
  title?: string
  description?: string
  noindex?: boolean
  image?: string | null
  author?: string
  publishedDate?: string
  keywords?: string
}
