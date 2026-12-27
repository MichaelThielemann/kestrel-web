import { describe, expect, it } from 'vitest'
import { adminRoots, disableAdminOnlyPrefetch, type ManifestChunk } from './reachability'

function manifest(): Record<string, ManifestChunk> {
  const chunk = (file: string, extra: Partial<ManifestChunk> = {}): ManifestChunk => ({
    file,
    prefetch: true,
    ...extra,
  })
  return {
    'entry.js': chunk('entry.js', {
      isEntry: true,
      imports: ['_vue.js'],
      dynamicImports: [
        'layouts/default.vue',
        'layouts/admin.vue',
        'middleware/admin-auth.ts',
        'components/OwnField.vue',
      ],
    }),
    '_vue.js': chunk('vue.js'),
    'layouts/default.vue': chunk('default.js', { imports: ['_vue.js', '_link.js'], css: ['default.css'] }),
    'default.css': chunk('default.css'),
    '_link.js': chunk('link.js'),
    'layouts/admin.vue': chunk('admin-layout.js', { imports: ['_ui.js', '_link.js'], css: ['admin.css'] }),
    'admin.css': chunk('admin.css'),
    'middleware/admin-auth.ts': chunk('admin-auth.js', { imports: ['_vue.js'] }),
    '_ui.js': chunk('ui.js', { css: ['ui.css'] }),
    'ui.css': chunk('ui.css'),
    'components/OwnField.vue': chunk('own-field.js', { imports: ['_ui.js'] }),
    'pages/[...slug].vue': chunk('slug.js', { imports: ['_link.js'], dynamicImports: ['components/Gallery.vue'] }),
    'components/Gallery.vue': chunk('gallery.js', { imports: ['_vue.js'] }),
    'pages/admin/index.vue': chunk('admin-index.js', { imports: ['_ui.js', '_admin-only.js'] }),
    'pages/admin/extra.vue': chunk('extra.js', { imports: ['_admin-only.js'] }),
    '_admin-only.js': chunk('admin-only.js'),
  }
}

const ADMIN_FILES = new Set(['admin-layout.js', 'admin-auth.js', 'ui.js', 'admin-index.js'])
const ADMIN_PAGES = ['pages/admin/index.vue', 'pages/admin/extra.vue']
const PUBLIC_PAGES = ['pages/[...slug].vue']

function prefetched(chunks: Record<string, ManifestChunk>): string[] {
  return Object.keys(chunks)
    .filter((key) => chunks[key]?.prefetch !== false)
    .sort()
}

describe('admin prefetch', () => {
  it('counts the admin pages and every dynamic import that loads admin code as admin', () => {
    expect([...adminRoots(manifest(), ADMIN_PAGES, ADMIN_FILES)].sort()).toEqual(
      ['components/OwnField.vue', 'layouts/admin.vue', 'middleware/admin-auth.ts', ...ADMIN_PAGES].sort(),
    )
  })

  it('does not count a dynamic import as admin for admin code the entry loads anyway', () => {
    const chunks = manifest()
    expect(adminRoots(chunks, [], new Set(['vue.js'])).has('components/Gallery.vue')).toBe(false)
  })

  it('turns prefetch off for every chunk only the admin reaches, shared chunks and stylesheets included', () => {
    const chunks = manifest()
    disableAdminOnlyPrefetch(chunks, PUBLIC_PAGES, adminRoots(chunks, ADMIN_PAGES, ADMIN_FILES))
    expect(prefetched(chunks)).toEqual([
      '_link.js',
      '_vue.js',
      'components/Gallery.vue',
      'default.css',
      'entry.js',
      'layouts/default.vue',
      'pages/[...slug].vue',
    ])
    expect(chunks['_admin-only.js']?.prefetch).toBe(false)
    expect(chunks['_ui.js']?.prefetch).toBe(false)
    expect(chunks['ui.css']?.prefetch).toBe(false)
  })

  it('keeps prefetch on a chunk the public site and the admin share', () => {
    const chunks = manifest()
    disableAdminOnlyPrefetch(chunks, PUBLIC_PAGES, adminRoots(chunks, ADMIN_PAGES, ADMIN_FILES))
    expect(chunks['_link.js']?.prefetch).toBe(true)
  })

  it('returns the keys it turned off and leaves one already off alone', () => {
    const chunks = manifest()
    const extra = chunks['pages/admin/extra.vue']
    if (extra) extra.prefetch = false
    const disabled = disableAdminOnlyPrefetch(chunks, PUBLIC_PAGES, adminRoots(chunks, ADMIN_PAGES, ADMIN_FILES))
    expect(disabled).not.toContain('pages/admin/extra.vue')
    expect(disabled).toContain('_admin-only.js')
  })
})
