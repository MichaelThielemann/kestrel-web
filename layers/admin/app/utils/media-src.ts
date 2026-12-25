import type { MediaItem } from '#kestrel-admin/types/api'

/** The address of the original as the admin shows it: with the version of the item, so a file replaced at the same address is loaded again. */
export function originalSrc(item: Pick<MediaItem, 'path'> & { updatedAt?: number }): string {
  return item.updatedAt === undefined ? item.path : `${item.path}?v=${item.updatedAt}`
}

/** The oriented dimensions a browser displays the image at `src` with, `null` where it cannot show it. */
export function loadImageSize(src: string): Promise<{ width: number, height: number } | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image.naturalWidth > 0 && image.naturalHeight > 0 ? { width: image.naturalWidth, height: image.naturalHeight } : null)
    image.onerror = () => resolve(null)
    image.src = src
  })
}
