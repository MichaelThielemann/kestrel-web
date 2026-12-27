import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, describe, expect, it } from 'vitest'
import type { Component } from 'vue'
import PlaygroundImage from '../../../../playground/app/blocks/Image.vue'
import DecorativeImage from '../__fixtures__/DecorativeImage.vue'

const unregister: Array<() => void> = []
const requestedLocales: string[] = []

afterEach(() => {
  while (unregister.length > 0) unregister.pop()?.()
  requestedLocales.length = 0
})

function serveMedia(id: string, altByLocale: Record<string, string | null>): void {
  unregister.push(
    registerEndpoint(`/api/media/${id}`, {
      method: 'GET',
      handler: (event) => {
        const locale = String(getQuery(event).locale ?? '')
        requestedLocales.push(locale)
        return {
          id,
          path: `/media/${id}/photo.jpg`,
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
          size: 12345,
          width: 1200,
          height: 900,
          alt: altByLocale[locale] ?? null,
          title: null,
          description: null,
          provenance: { origin: 'human' },
          variants: [],
        }
      },
    }),
  )
}

async function altOf(block: Component, id: string, props: Record<string, unknown>): Promise<string | undefined> {
  const wrapper = await mountSuspended(block, { props: { image: id, ...props } })
  return wrapper.get('img').attributes('alt')
}

const LIBRARY_ALT = { de: 'Ein Verlauf', en: 'A gradient' }

describe('the playground image block', () => {
  it('renders the media library alt text in the site language when its alt field is empty', async () => {
    serveMedia('m1', LIBRARY_ALT)
    const alt = await altOf(PlaygroundImage, 'm1', { alt: '' })
    expect(requestedLocales).toEqual(['de'])
    expect(alt).toBe(LIBRARY_ALT.de)
  })

  it('renders the media library alt text when its alt field holds only spaces', async () => {
    serveMedia('m2', LIBRARY_ALT)
    expect(await altOf(PlaygroundImage, 'm2', { alt: '   ' })).toBe(LIBRARY_ALT.de)
  })

  it('renders the media library alt text when its alt field was never set', async () => {
    serveMedia('m3', LIBRARY_ALT)
    expect(await altOf(PlaygroundImage, 'm3', {})).toBe(LIBRARY_ALT.de)
  })

  it('renders the alt field when it is filled', async () => {
    serveMedia('m4', LIBRARY_ALT)
    expect(await altOf(PlaygroundImage, 'm4', { alt: 'The team in 2026' })).toBe('The team in 2026')
  })

  it('renders an empty alt when neither the field nor the library has one', async () => {
    serveMedia('m5', { de: null, en: null })
    expect(await altOf(PlaygroundImage, 'm5', { alt: '' })).toBe('')
  })
})

describe('the documented decorative image block', () => {
  it('renders an empty alt when the use is marked decorative, whatever the field and the library say', async () => {
    serveMedia('d1', LIBRARY_ALT)
    expect(await altOf(DecorativeImage, 'd1', { alt: 'A field value', decorative: true })).toBe('')
  })

  it('falls back to the media library alt text when it is not decorative and its alt field is empty', async () => {
    serveMedia('d2', LIBRARY_ALT)
    expect(await altOf(DecorativeImage, 'd2', { alt: '', decorative: false })).toBe(LIBRARY_ALT.de)
  })
})
