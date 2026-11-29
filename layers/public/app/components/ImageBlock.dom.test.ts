import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { ImageMedia } from '../utils/public-shapes'
import PlaygroundImage from '../../../../playground/app/blocks/Image.vue'

function media(alt: string | null): ImageMedia {
  return {
    id: 'm1',
    path: '/media/m1/photo.jpg',
    filename: 'photo.jpg',
    contentType: 'image/jpeg',
    size: 12345,
    width: 1200,
    height: 900,
    alt,
    title: null,
    description: null,
    provenance: { origin: 'human' },
    variants: [],
  }
}

async function altOf(blockAlt: string | undefined, libraryAlt: string | null): Promise<string | undefined> {
  const wrapper = await mountSuspended(PlaygroundImage, { props: { image: boundaryCast<string>(media(libraryAlt), 'host'), ...(blockAlt === undefined ? {} : { alt: blockAlt }) } })
  return wrapper.get('img').attributes('alt')
}

describe('the playground image block', () => {
  it('falls back to the media library alt text when its alt field is empty', async () => {
    expect(await altOf('', 'A gradient')).toBe('A gradient')
  })

  it('falls back to the media library alt text when its alt field holds only spaces', async () => {
    expect(await altOf('   ', 'A gradient')).toBe('A gradient')
  })

  it('falls back to the media library alt text when its alt field was never set', async () => {
    expect(await altOf(undefined, 'A gradient')).toBe('A gradient')
  })

  it('renders the alt field when it is filled', async () => {
    expect(await altOf('The team in 2026', 'A gradient')).toBe('The team in 2026')
  })

  it('renders an empty alt when neither the field nor the library has one', async () => {
    expect(await altOf('', null)).toBe('')
  })
})
