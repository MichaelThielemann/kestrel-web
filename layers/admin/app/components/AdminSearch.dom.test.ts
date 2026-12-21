import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { useAdminSearch } from '#kestrel-admin/composables/useAdminSearch'
import { clearRecordLists } from '../utils/record-lists'
import AdminSearch from './AdminSearch.vue'

function collection(name: string, plural: string, extra: Partial<AdminCollection> = {}): AdminCollection {
  return {
    name, mode: 'multi', translatable: false, routed: false, published: false, hasSlug: true, seo: false, status: false, layoutField: false,
    blocks: { enabled: false }, editor: 'fields', nav: true, placement: 'rail', label: { singular: plural, plural },
    fields: { title: { type: 'text', required: false, unique: false }, slug: { type: 'text', required: false, unique: false } }, fieldLayout: [],
    capabilities: { listAll: { method: 'GET', path: `/${name}` } }, ...extra,
  }
}

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [
    collection('pages', 'Pages'),
    collection('posts', 'Posts'),
    collection('private', 'Private', { capabilities: {} }),
  ],
  features: [],
  capabilities: { listMedia: { method: 'GET', path: '/media' } },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  forbidden: computed(() => false),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
const { navigated } = vi.hoisted(() => ({ navigated: [] as string[] }))
mockNuxtImport('navigateTo', () => (to: string) => { navigated.push(to) })

const initialRows = {
  pages: [
    { id: 'p1', title: 'Contact', slug: 'contact' },
    { id: 'p2', title: 'About the company', slug: 'about' },
    { id: 'p3', title: 'Careers', slug: 'jobs' },
  ],
  posts: [{ id: 'n1', title: 'Company news', slug: 'company-news' }],
}
const rows: Record<string, { id: string; title: string; slug: string }[]> = structuredClone(initialRows)
const file = (id: string, filename: string): MediaItem => ({
  id, filename, folder: 'brand', contentType: 'image/png', size: 10, path: `/media/${id}/${filename}`, available: true,
  createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, textOrigin: { alt: null, description: null, title: null }, width: null, height: null, alt: null, title: null,
  description: null, variants: [], variantCounts: { done: 0, pending: 0, error: 0, failed: 0 }, focus: null, framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
})
const requested: string[] = []
const failing = new Set<string>()
const unregisterAll: (() => void)[] = []

beforeEach(() => {
  clearRecordLists()
  Object.assign(rows, structuredClone(initialRows))
  navigated.length = 0
  requested.length = 0
  failing.clear()
  for (const name of ['pages', 'posts', 'private']) {
    unregisterAll.push(registerEndpoint(`/api/${name}`, {
      method: 'GET',
      handler: () => {
        requested.push(name)
        if (failing.has(name)) throw createError({ statusCode: 500, statusMessage: 'down' })
        const items = rows[name] ?? []
        return { items, total: items.length }
      },
    }))
  }
  unregisterAll.push(registerEndpoint('/api/media', {
    method: 'GET',
    handler: (event) => {
      const q = String(getQuery(event).q ?? '')
      if (failing.has('media')) throw createError({ statusCode: 500, statusMessage: 'down' })
      const items = [file('m1', 'company-logo.png'), file('m2', 'team.jpg')].filter((item) => item.filename.includes(q))
      return { items, total: items.length }
    },
  }))
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  useAdminSearch().hide()
})

async function mountSearch() {
  const wrapper = await mountSuspended(AdminSearch, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

const shortcut = (target: EventTarget = document.body, init: KeyboardEventInit = {}) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true, ...init }))
const input = () => document.body.querySelector<HTMLInputElement>('[role="combobox"]')
const options = () => [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
const groups = () => [...document.body.querySelectorAll('.ui-combobox__group-label')].map((el) => el.textContent)

async function open() {
  await mountSearch()
  shortcut()
  await vi.waitFor(() => expect(input()).not.toBeNull())
}

async function type(text: string) {
  const field = input()
  if (!field) throw new Error('no search field')
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

describe('the admin search', () => {
  it('opens with Ctrl+K, puts the focus in the search field and lists the admin sections first', async () => {
    await open()
    await vi.waitFor(() => expect(document.activeElement).toBe(input()))
    expect(input()?.getAttribute('aria-autocomplete')).toBe('list')
    expect(document.body.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe('Search results')
    expect(options()).toEqual(['Overview', 'Pages', 'Posts', 'Media'])
  })

  it('also opens with Cmd+K and closes again with the same key', async () => {
    await mountSearch()
    shortcut(document.body, { ctrlKey: false, metaKey: true })
    await vi.waitFor(() => expect(input()).not.toBeNull())
    shortcut(input() ?? document.body)
    await vi.waitFor(() => expect(input()).toBeNull())
  })

  it('leaves Ctrl+K to a rich text editor', async () => {
    await mountSearch()
    const editor = document.createElement('div')
    editor.className = 'ProseMirror'
    const paragraph = document.createElement('p')
    editor.append(paragraph)
    document.body.append(editor)
    onTestFinished(() => editor.remove())
    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })
    paragraph.dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(false)
    expect(input()).toBeNull()
  })

  it('does not open over another dialog', async () => {
    await mountSearch()
    const other = document.createElement('div')
    other.setAttribute('role', 'dialog')
    document.body.append(other)
    onTestFinished(() => other.remove())
    shortcut()
    await nextTick()
    expect(input()).toBeNull()
  })

  it('finds documents grouped by collection and a media file by name, and jumps to the one picked', async () => {
    await open()
    await type('company')
    await vi.waitFor(() => expect(options()).toContain('company-logo.png brand'))
    expect(groups()).toEqual(['Pages', 'Posts', 'Media'])
    expect(options()).toEqual(['About the company about', 'Company news company-news', 'company-logo.png brand'])
    input()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    input()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(navigated).toEqual(['/admin/posts/n1']))
    await vi.waitFor(() => expect(input()).toBeNull())
  })

  it('opens a media file in the library by its id', async () => {
    await open()
    await type('logo')
    await vi.waitFor(() => expect(options()).toEqual(['company-logo.png brand']))
    document.body.querySelector<HTMLElement>('[role="option"]')?.click()
    await vi.waitFor(() => expect(navigated).toEqual(['/admin/media?file=m1']))
  })

  it('searches only collections the caller may list', async () => {
    await open()
    await vi.waitFor(() => expect(requested.sort()).toEqual(['pages', 'posts']))
  })

  it('says so when nothing matches, with no empty listbox left behind', async () => {
    await open()
    await type('zzz')
    await vi.waitFor(() => expect(document.body.querySelector('.ui-combobox__note')?.textContent).toBe('No results for “zzz”'))
    expect(document.body.querySelector('[role="listbox"]')).toBeNull()
  })

  it('names a source that failed, keeps the results of the others and searches it again on retry', async () => {
    failing.add('posts')
    await open()
    await type('company')
    await vi.waitFor(() => expect(document.body.querySelector('.admin-search__alert')?.textContent).toContain('Posts'))
    expect(options()).toContain('About the company about')
    failing.delete('posts')
    document.body.querySelector<HTMLElement>('.admin-search__alert button')?.click()
    await vi.waitFor(() => expect(options()).toContain('Company news company-news'))
    expect(document.body.querySelector('.admin-search__alert')).toBeNull()
  })

  it('says so when a collection holds more entries than the search reads', async () => {
    rows.posts = Array.from({ length: 2000 }, (_, n) => ({ id: `n${n}`, title: `Post ${n}`, slug: `post-${n}` }))
    await open()
    await vi.waitFor(() => expect(requested).toContain('posts'))
    expect(document.body.querySelector('.admin-search__alert')).toBeNull()
    await type('post 19')
    await vi.waitFor(() => expect(document.body.querySelector('.admin-search__alert')?.textContent).toContain('Posts'))
    expect(document.body.querySelector('.admin-search__alert')?.textContent).toContain('2000')
  })

  it('reports a failed media search without losing the document results', async () => {
    failing.add('media')
    await open()
    await type('company')
    await vi.waitFor(() => expect(document.body.querySelector('.admin-search__alert')?.textContent).toContain('Media'))
    expect(options()).toContain('Company news company-news')
  })

  it('clears the text when it is closed', async () => {
    await open()
    await type('about')
    useAdminSearch().hide()
    await vi.waitFor(() => expect(input()).toBeNull())
    shortcut()
    await vi.waitFor(() => expect(input()?.value).toBe(''))
  })
})
