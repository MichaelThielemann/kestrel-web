import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import MediaFolderTree from './MediaFolderTree.vue'

const counts = new Map([
  ['brand', 1],
  ['brand/logos', 2],
  ['brand/logos/old', 4],
  ['events', 8],
])

async function mountTree(props: Partial<InstanceType<typeof MediaFolderTree>['$props']> = {}) {
  const wrapper = await mountSuspended(MediaFolderTree, {
    props: { counts, folder: '', rootTotal: 20, canCreateFolder: true, ...props },
    attachTo: document.body,
  })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

const names = (wrapper: Awaited<ReturnType<typeof mountTree>>) =>
  wrapper.findAll('[role="treeitem"] .media-folders__name').map((el) => el.text())

describe('MediaFolderTree selected row', () => {
  it('scrolls the selected row into view on mount and when the folder changes', async () => {
    const seen: string[] = []
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function scroll(this: HTMLElement, arg?: boolean | ScrollIntoViewOptions) {
      seen.push(`${this.dataset.test}:${typeof arg === 'object' ? arg.block : ''}`)
    }
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = original
    })

    const wrapper = await mountTree({ folder: 'brand/logos' })
    await vi.waitFor(() => expect(seen).toContain('tree-brand/logos:nearest'))

    await wrapper.setProps({ folder: 'events' })
    await vi.waitFor(() => expect(seen).toContain('tree-events:nearest'))
  })
})

describe('MediaFolderTree rows', () => {
  it('lists all media and the top-level folders with the files of each folder and everything below it', async () => {
    const wrapper = await mountTree()

    expect(names(wrapper)).toEqual(['All media', 'brand', 'events'])
    expect(wrapper.findAll('[role="treeitem"] .media-folders__count').map((el) => el.text())).toEqual(['20', '7', '8'])
  })

  it('leaves the count of all media out until it is known', async () => {
    const wrapper = await mountTree({ rootTotal: null })

    expect(wrapper.get('[data-test="tree-root"]').find('.media-folders__count').exists()).toBe(false)
  })

  it('opens the folders on the way to the current folder and marks it selected', async () => {
    const wrapper = await mountTree({ folder: 'brand/logos' })

    expect(names(wrapper)).toEqual(['All media', 'brand', 'logos', 'old', 'events'])
    expect(wrapper.get('[data-test="tree-brand/logos"]').attributes('aria-selected')).toBe('true')
    expect(wrapper.get('[data-test="tree-brand"]').attributes('aria-selected')).toBe('false')
    expect(wrapper.get('[data-test="tree-brand/logos"]').attributes('aria-level')).toBe('2')
    expect(wrapper.get('[data-test="tree-brand"]').attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-test="tree-events"]').attributes('aria-expanded')).toBeUndefined()
  })

  it('marks the folder under a drag as the drop target and names every row as a folder to drop on', async () => {
    const wrapper = await mountTree({ dropTargetPath: 'events' })

    expect(wrapper.get('[data-test="tree-events"]').classes()).toContain('is-drop-target')
    expect(wrapper.get('[data-test="tree-brand"]').classes()).not.toContain('is-drop-target')
    expect(wrapper.findAll('[role="treeitem"]').map((el) => el.attributes('data-drop-folder'))).toEqual([
      '',
      'brand',
      'events',
    ])
  })
})

describe('MediaFolderTree row layout', () => {
  it('draws all media with a picture icon and every folder with a folder icon', async () => {
    const wrapper = await mountTree()

    expect(wrapper.get('[data-test="tree-root"] .media-folders__icon').attributes('data-icon')).toBe('image')
    expect(wrapper.get('[data-test="tree-brand"] .media-folders__icon').attributes('data-icon')).toBe('folder')
  })

  it('starts every row with its icon and puts the chevron of a folder with subfolders after the name', async () => {
    const wrapper = await mountTree()

    for (const row of wrapper.findAll('[role="treeitem"]'))
      expect(row.element.firstElementChild?.classList.contains('media-folders__icon')).toBe(true)
    expect(
      wrapper
        .get('[data-test="tree-brand"] .media-folders__name')
        .element.nextElementSibling?.getAttribute('data-test'),
    ).toBe('tree-toggle')
    expect(wrapper.find('[data-test="tree-events"] [data-test="tree-toggle"]').exists()).toBe(false)
  })
})

describe('MediaFolderTree actions', () => {
  it('navigates to the folder of a clicked row, and to the top level for all media', async () => {
    const wrapper = await mountTree({ folder: 'events' })

    await wrapper.get('[data-test="tree-brand"]').trigger('click')
    await wrapper.get('[data-test="tree-root"]').trigger('click')

    expect(wrapper.emitted('navigate')).toEqual([['brand'], ['']])
  })

  it('opens and closes a folder with its chevron without navigating', async () => {
    const wrapper = await mountTree()

    await wrapper.get('[data-test="tree-brand"] [data-test="tree-toggle"]').trigger('click')
    expect(names(wrapper)).toEqual(['All media', 'brand', 'logos', 'events'])
    await wrapper.get('[data-test="tree-brand"] [data-test="tree-toggle"]').trigger('click')
    expect(names(wrapper)).toEqual(['All media', 'brand', 'events'])
    expect(wrapper.emitted('navigate')).toBeUndefined()
  })

  it('offers a new folder through the plus button, and none without the right to create one', async () => {
    const wrapper = await mountTree()
    await wrapper.get('[data-test="media-folders-add"]').trigger('click')
    expect(wrapper.emitted('new-folder')).toHaveLength(1)
    expect(wrapper.get('[data-test="media-folders-add"]').attributes('aria-label')).toBe('New folder')

    await wrapper.setProps({ canCreateFolder: false })
    expect(wrapper.find('[data-test="media-folders-add"]').exists()).toBe(false)
  })

  it('names the current folder on the phone toggle and opens the tree with it', async () => {
    const wrapper = await mountTree({ folder: 'brand/logos' })
    const toggle = wrapper.get('[data-test="media-folders-toggle"]')

    expect(toggle.text()).toBe('Folder: logos')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('.media-folders').classes()).toContain('media-folders--open')
    await wrapper.get('[data-test="tree-events"]').trigger('click')
    expect(wrapper.get('.media-folders').classes()).not.toContain('media-folders--open')
  })
})

describe('MediaFolderTree keyboard', () => {
  const key = (wrapper: Awaited<ReturnType<typeof mountTree>>, row: string, k: string) =>
    wrapper.get(`[data-test="tree-${row}"]`).trigger('keydown', { key: k })

  it('keeps one row in the tab order, the selected one', async () => {
    const wrapper = await mountTree({ folder: 'events' })

    expect(wrapper.findAll('[role="treeitem"]').map((el) => el.attributes('tabindex'))).toEqual(['-1', '-1', '0'])
  })

  it('moves with the arrow keys, Home and End, and wraps nothing', async () => {
    const wrapper = await mountTree()

    await key(wrapper, 'root', 'ArrowDown')
    expect(document.activeElement?.getAttribute('data-test')).toBe('tree-brand')
    await key(wrapper, 'brand', 'End')
    expect(document.activeElement?.getAttribute('data-test')).toBe('tree-events')
    await key(wrapper, 'events', 'ArrowDown')
    expect(document.activeElement?.getAttribute('data-test')).toBe('tree-events')
    await key(wrapper, 'events', 'Home')
    expect(document.activeElement?.getAttribute('data-test')).toBe('tree-root')
  })

  it('opens a folder with the right arrow, steps into it, and closes it or steps out with the left arrow', async () => {
    const wrapper = await mountTree()

    await key(wrapper, 'brand', 'ArrowRight')
    expect(names(wrapper)).toEqual(['All media', 'brand', 'logos', 'events'])
    await key(wrapper, 'brand', 'ArrowRight')
    expect(document.activeElement?.getAttribute('data-test')).toBe('tree-brand/logos')
    await key(wrapper, 'brand/logos', 'ArrowLeft')
    expect(document.activeElement?.getAttribute('data-test')).toBe('tree-brand')
    await key(wrapper, 'brand', 'ArrowLeft')
    expect(names(wrapper)).toEqual(['All media', 'brand', 'events'])
  })

  it('navigates with Enter and Space', async () => {
    const wrapper = await mountTree()

    await key(wrapper, 'events', 'Enter')
    await key(wrapper, 'brand', ' ')

    expect(wrapper.emitted('navigate')).toEqual([['events'], ['brand']])
  })
})

describe('MediaFolderTree long names', () => {
  it('makes a folder name that is cut off a tab stop, and leaves one that fits alone', async () => {
    const widths = { clientWidth: 40, scrollWidth: 200 }
    for (const [name, value] of Object.entries(widths)) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get(this: HTMLElement) {
          return this.textContent === 'events' ? value : 0
        },
      })
      onTestFinished(() => {
        Reflect.deleteProperty(HTMLElement.prototype, name)
      })
    }
    const wrapper = await mountTree()
    const name = (path: string) => wrapper.get(`[data-test="tree-${path}"] .media-folders__name`)

    await vi.waitFor(() => expect(name('events').attributes('tabindex')).toBe('0'))
    expect(name('brand').attributes('tabindex')).toBeUndefined()
  })
})

describe('MediaFolderTree selected row, late rows', () => {
  it('scrolls the selected row into view once its folder is listed', async () => {
    const seen: string[] = []
    const original = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function scroll(this: HTMLElement) {
      seen.push(this.dataset.test ?? '')
    }
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = original
    })

    const wrapper = await mountTree({ folder: 'brand/logos', counts: new Map() })
    expect(seen).not.toContain('tree-brand/logos')

    await wrapper.setProps({ counts })
    await vi.waitFor(() => expect(seen).toContain('tree-brand/logos'))
  })
})
