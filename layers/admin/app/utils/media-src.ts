import type { MediaItem } from '#kestrel-admin/types/api'

/** What tells one state of an item from the next: when it changed, or its size for a role that may not read that. */
export type ItemVersion = Partial<Pick<MediaItem, 'updatedAt' | 'size'>>

/** The address of the original as the admin shows it: with the version of the item, so a file replaced at the same address is loaded again. */
export function originalSrc(item: Pick<MediaItem, 'path'> & ItemVersion): string {
  const version = item.updatedAt ?? item.size
  return version === undefined ? item.path : `${item.path}?v=${version}`
}

/** The oriented dimensions a browser displays the image at `src` with, `null` where it cannot show it. */
export function loadImageSize(src: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () =>
      resolve(
        image.naturalWidth > 0 && image.naturalHeight > 0
          ? { width: image.naturalWidth, height: image.naturalHeight }
          : null,
      )
    image.onerror = () => resolve(null)
    image.src = src
  })
}
