import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RevisionSummary } from '#kestrel-admin/types/api'
import { layoutRevisions } from '#kestrel-admin/utils/revision-lanes'
import PageHistoryTree from './PageHistoryTree.vue'

function revision(id: string, parentId: string | null, extra: Partial<RevisionSummary> = {}): RevisionSummary {
  return {
    id,
    collection: 'pages',
    documentId: 'p1',
    locale: 'de',
    parentId,
    createdAt: 1758000000000,
    author: { id: 'u1', name: 'admin' },
    kind: 'save',
    label: null,
    status: 'draft',
    live: false,
    bytes: 100,
    skipped: false,
    ...extra,
  }
}

const ITEMS = [
  revision('d', 'a', { kind: 'restore' }),
  revision('c', 'b'),
  revision('b', 'a', { live: true }),
  revision('a', null),
]

function accessibleText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
  if (!(node instanceof Element) || node.getAttribute('aria-hidden') === 'true') return ''
  return Array.from(node.childNodes).map(accessibleText).join(' ').replace(/\s+/g, ' ').trim()
}

async function mountTree(selectedId: string | null = 'd') {
  return mountSuspended(PageHistoryTree, {
    props: { layout: layoutRevisions(ITEMS, 'd'), selectedId, hasMore: false, loadingMore: false, busy: false },
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('PageHistoryTree', () => {
  it('names the branch beside the time, and beside the author in a narrow window, where the pills need the line', async () => {
    const lines = (wrapper: Awaited<ReturnType<typeof mountTree>>) =>
      ['.history-tree__line-1', '.history-tree__line-2'].map((line) => wrapper.get(line).text().includes('Branch 1'))
    const wide = await mountTree()
    expect(lines(wide)).toEqual([true, false])
    wide.unmount()

    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media === '(max-width: 30rem)',
      media,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const narrow = await mountTree()
    expect(lines(narrow)).toEqual([false, true])
    expect(narrow.get('.history-tree__line-2').text()).toMatch(/^admin · Branch 1/)
    narrow.unmount()
  })

  it('renders one option per revision inside a labelled listbox', async () => {
    const wrapper = await mountTree()
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
    expect(wrapper.findAll('[role="option"]')).toHaveLength(4)
    wrapper.unmount()
  })

  it('names each option by its screen-reader sentence alone, with the visible row text hidden from assistive technology', async () => {
    const wrapper = await mountTree()
    for (const option of wrapper.findAll('[role="option"]')) {
      expect(option.findAll('.history-tree__text')).toHaveLength(1)
      expect(option.find('.history-tree__text').attributes('aria-hidden')).toBe('true')
      expect(option.findAll('.history-tree__sr')).toHaveLength(1)
      expect(accessibleText(option.element)).toBe(option.find('.history-tree__sr').text())
    }
    wrapper.unmount()
  })

  it('carries time, author, branch and the row markers in the sentence that names the option', async () => {
    const wrapper = await mountTree()
    const names = wrapper.findAll('[role="option"]').map((option) => accessibleText(option.element))
    expect(names[0]).toMatch(/admin/)
    expect(names[0]).toContain('Branch 1')
    expect(names[0]).toContain('Restored')
    expect(names[0]).toContain('Current')
    expect(names[2]).toContain('Branch 2')
    expect(names[2]).toContain('Published')
    expect(names.every((name) => /\d/.test(name))).toBe(true)
    wrapper.unmount()
  })

  it('marks the selected option and gives it the only reachable tab stop', async () => {
    const wrapper = await mountTree('b')
    const options = wrapper.findAll('[role="option"]')
    expect(options.map((option) => option.attributes('aria-selected'))).toEqual(['false', 'false', 'true', 'false'])
    expect(options.filter((option) => option.attributes('tabindex') === '0')).toHaveLength(1)
    expect(options[2]?.attributes('tabindex')).toBe('0')
    wrapper.unmount()
  })

  it('names the branch, the origin and the markers in text, not only in colour', async () => {
    const wrapper = await mountTree()
    const first = wrapper.findAll('[role="option"]')[0]
    expect(first?.text()).toContain('Branch 1')
    expect(first?.text()).toContain('Restored')
    expect(first?.text()).toContain('Current')
    expect(wrapper.findAll('[role="option"]')[2]?.text()).toContain('Published')
    wrapper.unmount()
  })

  it('names an anonymised author as a deleted user, in the row and in its screen-reader text', async () => {
    const items = [revision('a', null, { author: { id: null, name: null } })]
    const wrapper = await mountSuspended(PageHistoryTree, {
      props: { layout: layoutRevisions(items, 'a'), selectedId: 'a', hasMore: false, loadingMore: false, busy: false },
    })
    const option = wrapper.find('[role="option"]')
    expect(option.text()).toContain('Deleted user')
    expect(option.text()).not.toContain('Unknown')
    wrapper.unmount()
  })

  it('separates the branches by lane so a second branch sits on lane 2', async () => {
    const wrapper = await mountTree()
    const rows = layoutRevisions(ITEMS, 'd').rows
    expect(rows.map((row) => row.branch)).toEqual([1, 2, 2, 1])
    expect(wrapper.findAll('[role="option"]')[1]?.text()).toContain('Branch 2')
    wrapper.unmount()
  })

  it('shows the branch point as a badge in the visible row, and a plain save as none', async () => {
    const wrapper = await mountTree()
    const options = wrapper.findAll('[role="option"]')
    expect(options[3]?.find('.history-tree__text').text()).toContain('Branch point')
    expect(options[0]?.find('.history-tree__text').text()).not.toContain('Branch point')
    wrapper.unmount()
  })

  it('marks a version with the status pills of the lists', async () => {
    const wrapper = await mountTree()
    const pill = (text: string) =>
      wrapper
        .findAll('.ui-badge')
        .find((badge) => badge.text() === text)
        ?.attributes('data-variant')
    expect([pill('Current'), pill('Published'), pill('Branch point'), pill('Restored')]).toEqual([
      'info',
      'success',
      'muted',
      'muted',
    ])
    wrapper.unmount()
  })

  it('lets a branch arm meet the node circle at its vertical centre', async () => {
    const wrapper = await mountTree()
    const fork = wrapper.findAll('[role="option"]')[3]
    const arm = fork?.find('path.history-tree__line')
    const node = fork?.find('circle.history-tree__node')

    expect(arm?.attributes('d')).toBe('M 26 0 L 26 14 Q 26 22 18 22 L 10 22')
    expect(node?.attributes('cx')).toBe('10')
    expect(node?.attributes('cy')).toBe('22')
  })

  it('gives two side branches that reuse a lane their own number and colour', async () => {
    const items = [
      revision('a8', 'a6'),
      revision('a7', 'a5'),
      revision('a6', 'a4'),
      revision('a5', 'a4'),
      revision('a4', 'a3'),
      revision('a3', 'a1'),
      revision('a2', 'a1'),
      revision('a1', null),
    ]
    const wrapper = await mountSuspended(PageHistoryTree, {
      props: {
        layout: layoutRevisions(items, 'a8'),
        selectedId: 'a8',
        hasMore: false,
        loadingMore: false,
        busy: false,
      },
    })
    const options = wrapper.findAll('[role="option"]')

    expect(options[1]?.text()).toContain('Branch 2')
    expect(options[6]?.text()).toContain('Branch 3')
    expect(options[1]?.find('g')?.attributes('style')).not.toBe(options[6]?.find('g')?.attributes('style'))
    wrapper.unmount()
  })

  it('selects the next revision on ArrowDown and the last one on End', async () => {
    const wrapper = await mountTree('d')
    const list = wrapper.find('[role="listbox"]')

    await list.trigger('keydown', { key: 'ArrowDown' })
    await list.trigger('keydown', { key: 'End' })

    const emitted = wrapper.emitted('select')
    expect(emitted?.[0]).toEqual(['c'])
    expect(emitted?.[1]).toEqual(['a'])
    wrapper.unmount()
  })

  it('selects a revision on click and on Enter', async () => {
    const wrapper = await mountTree('d')
    const options = wrapper.findAll('[role="option"]')

    await options[1]?.trigger('click')
    await options[2]?.trigger('keydown', { key: 'Enter' })

    expect(wrapper.emitted('select')).toEqual([['c'], ['b']])
    wrapper.unmount()
  })

  it('offers older versions only while the server has more', async () => {
    const closed = await mountTree()
    expect(closed.text()).not.toContain('Load older')
    closed.unmount()

    const open = await mountSuspended(PageHistoryTree, {
      props: { layout: layoutRevisions(ITEMS, 'd'), selectedId: 'd', hasMore: true, loadingMore: false, busy: false },
    })
    expect(open.text()).toContain('Load older')
    open.unmount()
  })
})
