import { transliterate } from '@michaelthielemann/kestrel-media-default/transliterate'

export function slugify(input: string): string {
  if (typeof input !== 'string') return ''
  return transliterate(input)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
