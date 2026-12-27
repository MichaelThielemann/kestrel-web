import { describe, expect, it } from 'vitest'
import { isMissingAsset } from './asset-404'

describe('isMissingAsset', () => {
  it('lets a search index file through at the path it is served under', () => {
    expect(isMissingAsset('/_search/de.json')).toBe(false)
    expect(isMissingAsset('/site/_search/und.json', { baseURL: '/site/' })).toBe(false)
    for (const path of ['/_search/de.js', '/_search/nested/de.json', '/x/_search/de.json'])
      expect(isMissingAsset(path), path).toBe(true)
  })

  it('lets the data files pass to the route that answers them, and nothing else in their folder', () => {
    expect(isMissingAsset('/_data/team/de.json')).toBe(false)
    expect(isMissingAsset('/_data/team/de.2.json')).toBe(false)
    expect(isMissingAsset('/site/_data/team/und.json', { baseURL: '/site/' })).toBe(false)
    for (const path of ['/_data/de.json', '/_data/team/de.js', '/_data/team/nested/de.json', '/x/_data/team/de.json'])
      expect(isMissingAsset(path), path).toBe(true)
  })

  it('404s a path that looks like a static file with no route behind it', () => {
    expect(isMissingAsset('/favicon.png')).toBe(true)
    expect(isMissingAsset('/does-not-exist.css')).toBe(true)
  })

  it('passes through the exported index files at the site root only', () => {
    for (const path of ['/sitemap.xml', '/robots.txt', '/llms.txt', '/llms-full.txt'])
      expect(isMissingAsset(path), path).toBe(false)
    expect(isMissingAsset('/de/robots.txt')).toBe(true)
    expect(isMissingAsset('/Sitemap.xml')).toBe(true)
    expect(isMissingAsset('/llms.md')).toBe(true)
  })

  it('passes through /api, /media, /_nuxt, /__nuxt and /_ipx', () => {
    expect(isMissingAsset('/api/media/m1/file')).toBe(false)
    expect(isMissingAsset('/media/m1/photo.jpg')).toBe(false)
    expect(isMissingAsset('/media/m1/variants/thumb.webp')).toBe(false)
    expect(isMissingAsset('/_nuxt/entry.js')).toBe(false)
    expect(isMissingAsset('/__nuxt/foo.js')).toBe(false)
    expect(isMissingAsset('/_ipx/f_webp/foo.jpg')).toBe(false)
  })

  it('passes through a path with no extension and an .html path', () => {
    expect(isMissingAsset('/about')).toBe(false)
    expect(isMissingAsset('/about.html')).toBe(false)
  })

  it('passes through island payloads, /.well-known and the build assets at a moved path', () => {
    expect(isMissingAsset('/__nuxt_island/x_abc.json')).toBe(false)
    expect(isMissingAsset('/.well-known/security.txt')).toBe(false)
    expect(isMissingAsset('/site/_nuxt/entry.js', { baseURL: '/site/' })).toBe(false)
    expect(isMissingAsset('/site/_nuxt/entry.js')).toBe(true)
    expect(isMissingAsset('/assets/entry.js', { buildAssetsDir: '/assets/' })).toBe(false)
  })

  it('serves the assets at the root as plain files, so only the other mounts pass', () => {
    expect(isMissingAsset('/entry.js', { buildAssetsDir: '/' })).toBe(true)
    expect(isMissingAsset('/api/x.json', { buildAssetsDir: '/' })).toBe(false)
  })

  it('puts the Nuxt-owned paths below the base URL and keeps /api, /media and /.well-known at the origin root', () => {
    const options = { baseURL: '/site/' }
    expect(isMissingAsset('/site/__nuxt_island/x_abc.json', options)).toBe(false)
    expect(isMissingAsset('/site/_ipx/f_webp/a.jpg', options)).toBe(false)
    expect(isMissingAsset('/__nuxt_island/x_abc.json', options)).toBe(true)
    expect(isMissingAsset('/a/__nuxt_island/x.json', options)).toBe(true)
    expect(isMissingAsset('/.well-known/security.txt', options)).toBe(false)
    expect(isMissingAsset('/api/x.json', options)).toBe(false)
    expect(isMissingAsset('/media/m1/a.jpg', options)).toBe(false)
  })

  it('still 404s scanner paths and a missing file under /admin', () => {
    for (const path of [
      '/wp-login.php',
      '/.env',
      '/does-not-exist.css',
      '/admin/missing.js',
      '/.well-known.txt',
      '/__nuxt_island.json',
    ])
      expect(isMissingAsset(path), path).toBe(true)
  })

  describe('configured prefixes', () => {
    it('matches the path itself and everything below, not a longer sibling', () => {
      const prefixes = '/feed.xml, /feeds'
      expect(isMissingAsset('/feed.xml')).toBe(true)
      expect(isMissingAsset('/feed.xml', { prefixes })).toBe(false)
      expect(isMissingAsset('/feeds/a.xml', { prefixes })).toBe(false)
      expect(isMissingAsset('/feeds-x.xml', { prefixes })).toBe(true)
      expect(isMissingAsset('/feedxxml.xml', { prefixes: '/feed.xml' })).toBe(true)
    })

    it('reads the entries relative to the base URL', () => {
      const options = { baseURL: '/site/', prefixes: '/feed.xml' }
      expect(isMissingAsset('/site/feed.xml', options)).toBe(false)
      expect(isMissingAsset('/feed.xml', options)).toBe(true)
    })

    it('takes a string separated by commas or whitespace, or an array', () => {
      expect(isMissingAsset('/calendar.ics', { prefixes: '/feed.xml /calendar.ics' })).toBe(false)
      expect(isMissingAsset('/calendar.ics', { prefixes: ['/feed.xml', '/calendar.ics'] })).toBe(false)
    })

    it('strips a trailing slash and ignores empty entries, so / frees nothing', () => {
      expect(isMissingAsset('/feeds/a.xml', { prefixes: '/feeds/' })).toBe(false)
      expect(isMissingAsset('/a.xml', { prefixes: '/, ,//' })).toBe(true)
    })

    it('treats an unusable value as an empty list', () => {
      for (const prefixes of [undefined, null, 42, {}, [1, null], true])
        expect(isMissingAsset('/feed.xml', { prefixes }), String(prefixes)).toBe(true)
    })
  })
})
