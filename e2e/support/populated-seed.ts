import type { Api } from './api.ts'
import { gradientPng } from './png.ts'

/** How many pages and media files the populated fixture holds; both exceed the 25 rows a list shows on one page. */
export const POPULATED_PAGES = 60
export const POPULATED_MEDIA = 40

/** A page and a file whose names no other record shares, created first so that, with the newest record leading, they sit beyond the first page of a list. */
export const NEEDLE_PAGE = 'Zebrastreifen Sonderseite'
export const NEEDLE_FILE = 'Zebrastreifen-Foto.png'

const number = (index: number): string => String(index).padStart(2, '0')

async function inBatches<T>(items: readonly T[], size: number, run: (item: T) => Promise<unknown>): Promise<void> {
  for (let start = 0; start < items.length; start += size) await Promise.all(items.slice(start, start + size).map(run))
}

/** Fills a fresh playground instance with more pages and media files than one list page holds; nothing is published. */
export async function seedPopulated(api: Api): Promise<void> {
  await api.call('POST', '/pages', {
    locale: 'de',
    slug: 'zebrastreifen-sonderseite',
    title: NEEDLE_PAGE,
    status: 'draft',
    body: [],
  })
  await api.upload(NEEDLE_FILE, gradientPng(48, 32, [20, 20, 20], [230, 230, 230]))

  const indexes = Array.from({ length: POPULATED_PAGES }, (_, i) => i + 1)
  await inBatches(indexes, 10, (index) =>
    api.call('POST', '/pages', {
      locale: 'de',
      slug: `fixture-seite-${number(index)}`,
      title: `Fixture Seite ${number(index)}`,
      status: 'draft',
      body: [{ id: 's1', type: 'prose', props: { body: `<p>Seite ${number(index)}</p>` } }],
    }),
  )

  const files = Array.from({ length: POPULATED_MEDIA }, (_, i) => i + 1)
  await inBatches(files, 5, (index) =>
    api.upload(
      `Fixture-Foto-${number(index)}.png`,
      gradientPng(48, 32, [index * 5, 90, 160], [200, 80, 240 - index * 4]),
    ),
  )
}
