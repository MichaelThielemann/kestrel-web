import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import type { BlockRow, BlockTreeCtx } from '../utils/block-tree'
import BlockTree from './BlockTree.vue'

const heroBlock: SerializedBlock = { name: 'hero', label: 'Hero', fields: {} }
const containerBlock: SerializedBlock = { name: 'container', label: 'Container', slots: ['items'], fields: {} }

const flatBlocks: BlockRow[] = [
  { id: 'b1', type: 'hero', props: {} },
  { id: 'b2', type: 'hero', props: {} },
]

const nestedBlocks: BlockRow[] = [
  { id: 'c1', type: 'container', props: {}, slots: { items: [{ id: 'c1a', type: 'hero', props: {} }] } },
]

function createCtx(): BlockTreeCtx {
  return {
    byName: { hero: heroBlock, container: containerBlock },
    allowedTypes: [heroBlock, containerBlock],
    aliasedBlocks: [],
    ops: {
      select: vi.fn(),
      add: vi.fn(),
      remove: vi.fn(),
      move: vi.fn(),
      reorder: vi.fn(),
      duplicate: vi.fn(),
      copy: vi.fn(),
      pasteAfter: vi.fn(),
      jumpTo: vi.fn(),
    },
    clipboard: { count: 0, refresh: vi.fn(), pasteInto: vi.fn() },
    announce: vi.fn(),
  }
}

const moveUpLabel = (n: number, name = 'Hero') => interpolate(en['blocks.moveUp'], { n, name })
const moveDownLabel = (n: number, name = 'Hero') => interpolate(en['blocks.moveDown'], { n, name })
const moreLabel = (n: number, name = 'Hero') => interpolate(en['blocks.more'], { n, name })
const movedMessage = (label: string, pos: number, total: number) => interpolate(en['blocks.moved'], { label, pos, total })

async function firePointer(el: Element, type: string, init: { pointerId: number; clientY: number }): Promise<void> {
  el.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true }))
  await nextTick()
}

describe('BlockTree', () => {
  it('names the add button after a named slot, and plainly for the default slot', async () => {
    const named = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), parentId: 'c1', slotName: 'items', slotTitle: 'Linke Spalte' } })
    expect(named.find('.block-tree__add-btn').text()).toBe(interpolate(en['blocks.addInto'], { slot: 'Linke Spalte' }))
    const plain = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true, slotName: 'default' } })
    expect(plain.find('.block-tree__add-btn').text()).toBe(en['blocks.add'])
  })

  it('shows the declared slot label in the slot head and the add button, and names an unlabelled default slot Content', async () => {
    const ctx = createCtx()
    ctx.byName = {
      ...ctx.byName,
      columns: { name: 'columns', label: 'Columns', slots: ['left', 'right', 'default'], slotLabels: { left: { en: 'Left column', de: 'Linke Spalte' } }, fields: {} },
    }
    const blocks: BlockRow[] = [{ id: 'k1', type: 'columns', props: {}, slots: {} }]
    const wrapper = await mountSuspended(BlockTree, { props: { blocks, selectedId: null, ctx, root: true } })
    expect(wrapper.findAll('.block-tree__slot-label').map((w) => w.text())).toEqual(['Left column', 'Right', 'Content'])
    const adds = wrapper.findAll('.block-tree__add-btn').map((w) => w.text())
    expect(adds).toContain(interpolate(en['blocks.addInto'], { slot: 'Left column' }))
    expect(adds).toContain(interpolate(en['blocks.addInto'], { slot: 'Right' }))
    expect(adds).toContain(interpolate(en['blocks.addInto'], { slot: 'Content' }))
    expect(adds.filter((text) => text === en['blocks.add'])).toHaveLength(1)
  })

  it('renders a node per block, labelled from the block definition', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const labels = wrapper.findAll('.block-tree__node-name').map((w) => w.text())
    expect(labels).toEqual(['Hero', 'Hero'])
  })

  it('names a block without a label by its humanized type', async () => {
    const ctx = createCtx()
    ctx.byName = {}
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: [{ id: 'b9', type: 'call_to_action', props: {} }], selectedId: null, ctx, root: true } })
    expect(wrapper.findAll('.block-tree__node-name').map((w) => w.text())).toEqual(['Call to action'])
  })

  it('shows the alias or the start of the first text prop under the type and puts it in the accessible names', async () => {
    const ctx = createCtx()
    ctx.byName = { ...ctx.byName, text: { name: 'text', label: 'Text', fields: { heading: { type: 'text', required: false, unique: false }, body: { type: 'richtext', required: false, unique: false } } } }
    const blocks: BlockRow[] = [
      { id: 't1', type: 'text', alias: 'Intro', props: { heading: 'Ignored' } },
      { id: 't2', type: 'text', props: { heading: '', body: '<p>Fresh <b>spring</b> offers</p>' } },
      { id: 't3', type: 'text', props: {} },
    ]
    const wrapper = await mountSuspended(BlockTree, { props: { blocks, selectedId: null, ctx, root: true } })

    expect(wrapper.findAll('.block-tree__node-name').map((w) => w.text())).toEqual(['Text', 'Text', 'Text'])
    expect(wrapper.findAll('.block-tree__node-excerpt').map((w) => w.text())).toEqual(['Intro', 'Fresh spring offers'])
    expect(wrapper.findAll('.block-tree__node-excerpt').map((w) => w.attributes('title'))).toEqual([undefined, undefined])
    expect(wrapper.find(`button[aria-label="${moveDownLabel(1, 'Text – Intro')}"]`).exists()).toBe(true)
    expect(wrapper.find(`button[aria-label="${moveUpLabel(2, 'Text – Fresh spring offers')}"]`).exists()).toBe(true)
    expect(wrapper.find(`button[aria-label="${moreLabel(3, 'Text')}"]`).exists()).toBe(true)
  })

  it('offers the full text of a shortened excerpt in a tooltip on the row', async () => {
    const ctx = createCtx()
    ctx.byName = { ...ctx.byName, text: { name: 'text', label: 'Text', fields: { heading: { type: 'text', required: false, unique: false } } } }
    const long = 'The quick brown fox jumps over the lazy dog again and again'
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: [{ id: 't1', type: 'text', props: { heading: long } }], selectedId: null, ctx, root: true }, attachTo: document.body })

    const excerpt = wrapper.get('.block-tree__node-excerpt')
    expect(excerpt.text()).toBe('The quick brown fox jumps over the lazy…')
    expect(excerpt.attributes('title')).toBeUndefined()
    await wrapper.get('.block-tree__node-label').trigger('focus')
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(long))
    wrapper.unmount()
  })

  it('reads only this browser\'s copy when the picker opens and pastes from the picker through the clipboard', async () => {
    const ctx = createCtx()
    ctx.clipboard.count = 1
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true }, attachTo: document.body })

    await wrapper.get('.block-tree__add-btn').trigger('click')
    expect(ctx.clipboard.refresh).toHaveBeenCalledTimes(1)
    expect(ctx.clipboard.pasteInto).not.toHaveBeenCalled()

    const paste = document.body.querySelector<HTMLButtonElement>('.block-picker__paste button')
    expect(paste).not.toBeNull()
    paste?.click()
    await nextTick()
    expect(ctx.clipboard.pasteInto).toHaveBeenCalledWith(null, null)
    wrapper.unmount()
  })

  it('marks the blocks a save conflict kept, also inside a slot, and no other block, with the reason each stays', async () => {
    const ctx = { ...createCtx(), keptBlocks: new Map([['b2', 'edited' as const], ['c1a', 'container' as const]]) }
    const flat = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const marks = flat.findAll('.block-tree__kept')
    expect(marks).toHaveLength(1)
    expect(flat.find('[data-block-id="b2"] .block-tree__kept').text()).toBe(en['editor.conflictBlockKeptMarker'])
    expect(flat.find('[data-block-id="b2"] .block-tree__kept').attributes('title')).toBeUndefined()
    expect(flat.find('[data-block-id="b2"] .block-tree__node-label').text()).toContain(en['editor.conflictBlockKeptHintEdited'])
    const nested = await mountSuspended(BlockTree, { props: { blocks: nestedBlocks, selectedId: null, ctx, root: true } })
    expect(nested.findAll('.block-tree__kept')).toHaveLength(1)
    expect(nested.find('[data-block-id="c1a"] .block-tree__kept').exists()).toBe(true)
    expect(nested.find('[data-block-id="c1a"] .block-tree__node-label').text()).toContain(en['editor.conflictBlockKeptHintContainer'])
  })

  it('renders a nested tree for a block with slots', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: nestedBlocks, selectedId: null, ctx, root: true } })
    const nestedTrees = wrapper.findAllComponents(BlockTree)
    expect(nestedTrees.length).toBeGreaterThanOrEqual(1)
    expect(wrapper.get('.block-tree__slot-label').text()).toBe('Items')
    expect(wrapper.findAll('.block-tree__node-name').map((w) => w.text())).toEqual(['Container', 'Hero'])
  })

  it('marks the page root selected until a block is picked by click, and reflects that back as aria-pressed', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    expect(wrapper.get('.block-tree__root').attributes('aria-pressed')).toBe('true')

    await wrapper.get('.block-tree__node-label').trigger('click')
    expect(ctx.ops.select).toHaveBeenCalledWith('b1')

    await wrapper.setProps({ selectedId: 'b1' })
    expect(wrapper.get('.block-tree__root').attributes('aria-pressed')).toBe('false')
    const nodeButtons = wrapper.findAll('.block-tree__node-label')
    expect(nodeButtons[0]!.attributes('aria-pressed')).toBe('true')
    expect(nodeButtons[1]!.attributes('aria-pressed')).toBe('false')
  })

  it('selects the page root by clicking it', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: 'b1', ctx, root: true } })
    await wrapper.get('.block-tree__root').trigger('click')
    expect(ctx.ops.select).toHaveBeenCalledWith(null)
  })

  it('moves a block when its native, keyboard-reachable move controls are activated (Enter/Space activate a real button the same way)', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const moveDown = wrapper.get(`button[aria-label="${moveDownLabel(1)}"]`)
    expect(moveDown.element.tagName).toBe('BUTTON')
    expect(moveDown.attributes('tabindex')).toBeUndefined()
    await moveDown.trigger('click')
    expect(ctx.ops.move).toHaveBeenCalledWith('b1', 1)

    await wrapper.get(`button[aria-label="${moveUpLabel(2)}"]`).trigger('click')
    expect(ctx.ops.move).toHaveBeenCalledWith('b2', -1)
  })

  it('disables move-up on the first block and move-down on the last block', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    expect(wrapper.get(`button[aria-label="${moveUpLabel(1)}"]`).attributes('disabled')).toBeDefined()
    expect(wrapper.get(`button[aria-label="${moveDownLabel(2)}"]`).attributes('disabled')).toBeDefined()
  })

  it('gives the "more actions" trigger an accessible name from the i18n table', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    expect(wrapper.get(`button[aria-label="${moreLabel(1)}"]`)).toBeTruthy()
  })

  it('keeps every interactive control reachable by Tab', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const buttons = wrapper.findAll('button')
    expect(buttons.length).toBeGreaterThan(0)
    for (const button of buttons) {
      expect(button.attributes('tabindex')).toBeUndefined()
    }
  })

  it('announces the new position through ctx.announce when a block is moved with the arrow buttons', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    await wrapper.get(`button[aria-label="${moveDownLabel(1)}"]`).trigger('click')
    expect(ctx.announce).toHaveBeenCalledWith(movedMessage('Hero', 2, 2))
  })

  it('describes the move buttons with a shared hint that arrows reorder blocks at this level', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const moveDown = wrapper.get(`button[aria-label="${moveDownLabel(1)}"]`)
    const describedbyId = moveDown.attributes('aria-describedby')
    expect(describedbyId).toBeTruthy()
    expect(wrapper.get(`[id="${describedbyId}"]`).text()).toBe(en['blocks.moveHint'])
  })

  it('marks a block that directly has a validation error: styling class, aria-invalid, and an icon with an accessible name', async () => {
    const ctx = createCtx()
    const errorMessages = new Map([['b1', ['Heading is required.']]])
    const errorIds = new Set(['b1'])
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true, errorIds, errorMessages } })

    const errorNode = wrapper.get('[data-block-id="b1"]')
    expect(errorNode.classes()).toContain('block-tree__node--error')
    expect(errorNode.attributes('aria-invalid')).toBe('true')
    const icon = errorNode.get('.block-tree__error-icon')
    expect(icon.attributes('aria-label')).toBe(en['blocks.hasProblems'])

    const okNode = wrapper.get('[data-block-id="b2"]')
    expect(okNode.classes()).not.toContain('block-tree__node--error')
    expect(okNode.attributes('aria-invalid')).toBeUndefined()
  })

  it('marks an ancestor of a nested error with a subtle dot carrying its own accessible text, not the direct-error styling', async () => {
    const ctx = createCtx()
    const errorMessages = new Map([['c1a', ['Heading is required.']]])
    const errorIds = new Set(['c1', 'c1a'])
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: nestedBlocks, selectedId: null, ctx, root: true, errorIds, errorMessages } })

    const parentNode = wrapper.get('[data-block-id="c1"]')
    expect(parentNode.classes()).not.toContain('block-tree__node--error')
    expect(parentNode.attributes('aria-invalid')).toBeUndefined()
    const dot = parentNode.get('.block-tree__error-dot')
    expect(dot.attributes('aria-label')).toBe(en['blocks.invalid'])

    const childNode = wrapper.get('[data-block-id="c1a"]')
    expect(childNode.classes()).toContain('block-tree__node--error')
    expect(childNode.attributes('aria-invalid')).toBe('true')
  })

  describe('focus request', () => {
    it('moves DOM focus to a block row when focusRequest names it, including one nested in a slot', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, { props: { blocks: nestedBlocks, selectedId: null, ctx, root: true, focusRequest: null }, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await wrapper.setProps({ focusRequest: { id: 'c1a' } })
      expect(document.activeElement).toBe(wrapper.get('[data-block-id="c1a"] .block-tree__node-label').element)
    })

    it('re-focuses the same block on a repeated focusRequest for it', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true, focusRequest: null }, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await wrapper.setProps({ focusRequest: { id: 'b1' } })
      document.querySelector<HTMLElement>('[data-block-id="b2"] .block-tree__node-label')?.focus()
      await wrapper.setProps({ focusRequest: { id: 'b1' } })
      expect(document.activeElement).toBe(wrapper.get('[data-block-id="b1"] .block-tree__node-label').element)
    })

    it('ignores a focusRequest for an id that is not in the tree', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true, focusRequest: null }, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await wrapper.setProps({ focusRequest: { id: 'missing' } })
      expect(document.activeElement).not.toBe(wrapper.get('[data-block-id="b1"] .block-tree__node-label').element)
      expect(document.activeElement).not.toBe(wrapper.get('[data-block-id="b2"] .block-tree__node-label').element)
    })
  })

  it('gives each row a pointer-driven drag handle that is hidden from the accessibility tree and disables touch scrolling', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const handles = wrapper.findAll('.block-tree__handle')
    expect(handles.length).toBe(2)
    for (const handle of handles) {
      expect(handle.attributes('aria-hidden')).toBe('true')
      expect(handle.attributes('style')).toContain('touch-action')
    }
  })

  describe('drag reorder', () => {
    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('shows a drop indicator that follows the pointer and reorders through ctx.ops.reorder on release', async () => {
      const ctx = createCtx()
      const threeBlocks: BlockRow[] = [
        { id: 'b1', type: 'hero', props: {} },
        { id: 'b2', type: 'hero', props: {} },
        { id: 'b3', type: 'hero', props: {} },
      ]
      const wrapper = await mountSuspended(BlockTree, { props: { blocks: threeBlocks, selectedId: null, ctx, root: true } })

      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function mockRect(this: HTMLElement) {
        const index = Array.from(this.parentElement?.children ?? []).indexOf(this)
        const top = index * 40
        return { top, bottom: top + 40, height: 40, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }
      })

      const handle = wrapper.findAll('.block-tree__handle')[0]!
      await firePointer(handle.element, 'pointerdown', { pointerId: 1, clientY: 10 })
      await firePointer(handle.element, 'pointermove', { pointerId: 1, clientY: 90 })

      const rows = wrapper.findAll('.block-tree__node')
      expect(rows[0]!.find('.block-tree__indicator').exists()).toBe(false)
      expect(rows[1]!.find('.block-tree__indicator').exists()).toBe(false)
      expect(rows[2]!.find('.block-tree__indicator').exists()).toBe(true)

      await firePointer(handle.element, 'pointerup', { pointerId: 1, clientY: 90 })

      expect(ctx.ops.reorder).toHaveBeenCalledWith('b1', 1)
      expect(ctx.announce).toHaveBeenCalledWith(movedMessage('Hero', 2, 3))
    })

    it('does not reorder when the pointer is released back over the source row', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })

      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function mockRect(this: HTMLElement) {
        const index = Array.from(this.parentElement?.children ?? []).indexOf(this)
        const top = index * 40
        return { top, bottom: top + 40, height: 40, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }
      })

      const handle = wrapper.findAll('.block-tree__handle')[0]!
      await firePointer(handle.element, 'pointerdown', { pointerId: 1, clientY: 10 })
      await firePointer(handle.element, 'pointermove', { pointerId: 1, clientY: 15 })
      await firePointer(handle.element, 'pointerup', { pointerId: 1, clientY: 15 })

      expect(ctx.ops.reorder).not.toHaveBeenCalled()
      expect(ctx.announce).not.toHaveBeenCalled()
    })
  })
})

describe('BlockTree hidden blocks', () => {
  const hiddenNested: BlockRow[] = [
    { id: 'c1', type: 'container', props: {}, hidden: true, slots: { items: [{ id: 'c1a', type: 'hero', props: {} }] } },
    { id: 'b2', type: 'hero', props: {} },
  ]

  async function menuItems(wrapper: { get(selector: string): { trigger(event: string): Promise<void> } }, n: number, name: string): Promise<HTMLElement[]> {
    await wrapper.get(`button[aria-label="${moreLabel(n, name)}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    return [...document.querySelectorAll<HTMLElement>('.ui-menu__item')]
  }

  it('marks a hidden block with a grey line and an eye-off icon that names the state, not by colour alone', async () => {
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: null, ctx: createCtx(), root: true } })
    const label = wrapper.get('[data-block-id="c1"] .block-tree__node-label')
    expect(label.classes()).toContain('block-tree__node-label--hidden')
    const icon = label.get('.block-tree__hidden-icon')
    expect(icon.attributes('data-icon')).toBe('eye-off')
    expect(icon.attributes('role')).toBe('img')
    expect(icon.attributes('aria-label')).toBe(en['blocks.hiddenMarker'])
    expect(wrapper.get('[data-block-id="b2"] .block-tree__node-label').classes()).not.toContain('block-tree__node-label--hidden')
    expect(wrapper.find('[data-block-id="b2"] .block-tree__hidden-icon').exists()).toBe(false)
  })

  it('marks the children of a hidden block with a dashed line and words for a screen reader, without the icon', async () => {
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: null, ctx: createCtx(), root: true } })
    const child = wrapper.get('[data-block-id="c1a"] .block-tree__node-label')
    expect(child.classes()).toContain('block-tree__node-label--hidden-parent')
    expect(child.classes()).not.toContain('block-tree__node-label--hidden')
    expect(child.find('.block-tree__hidden-icon').exists()).toBe(false)
    expect(child.get('.block-tree__sr-only').text()).toBe(en['blocks.hiddenWithParent'])
  })

  it('keeps the selection line and the eye-off icon on a hidden block that is selected', async () => {
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: 'c1', ctx: createCtx(), root: true } })
    const label = wrapper.get('[data-block-id="c1"] .block-tree__node-label')
    expect(label.classes()).toEqual(expect.arrayContaining(['block-tree__node-label--selected', 'block-tree__node-label--hidden']))
    expect(label.attributes('aria-pressed')).toBe('true')
    expect(label.find('.block-tree__hidden-icon').exists()).toBe(true)
  })

  it('offers Hide in the row menu where blocks can be hidden, and hides through ctx.ops.setHidden', async () => {
    const ctx = createCtx()
    ctx.hideable = true
    ctx.ops.setHidden = vi.fn()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: null, ctx, root: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const shown = await menuItems(wrapper, 2, 'Hero')
    expect(shown.map((item) => item.textContent)).toEqual([en['blocks.menuDuplicate'], en['blocks.menuCopy'], en['blocks.menuPaste'], en['blocks.menuHide'], en['blocks.menuRemove']])
    shown[3]!.click()
    await vi.waitFor(() => expect(ctx.ops.setHidden).toHaveBeenCalledWith('b2', true))
  })

  it('offers Show for a hidden block', async () => {
    const ctx = createCtx()
    ctx.hideable = true
    ctx.ops.setHidden = vi.fn()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: null, ctx, root: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const items = await menuItems(wrapper, 1, 'Container')
    const show = items.find((item) => item.textContent === en['blocks.menuShow'])
    expect(show).toBeDefined()
    show!.click()
    await vi.waitFor(() => expect(ctx.ops.setHidden).toHaveBeenCalledWith('c1', false))
  })

  it('offers no Hide for a visible block where blocks cannot be hidden', async () => {
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: null, ctx: createCtx(), root: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const items = (await menuItems(wrapper, 2, 'Hero')).map((item) => item.textContent)
    expect(items).not.toContain(en['blocks.menuHide'])
    expect(items).not.toContain(en['blocks.menuShow'])
  })

  it('still offers Show for a hidden block where blocks cannot be hidden, so the block is never stuck', async () => {
    const ctx = createCtx()
    ctx.ops.setHidden = vi.fn()
    const wrapper = await mountSuspended(BlockTree, { props: { blocks: hiddenNested, selectedId: null, ctx, root: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    const items = await menuItems(wrapper, 1, 'Container')
    expect(items.map((item) => item.textContent)).not.toContain(en['blocks.menuHide'])
    const show = items.find((item) => item.textContent === en['blocks.menuShow'])
    expect(show).toBeDefined()
    show!.click()
    await vi.waitFor(() => expect(ctx.ops.setHidden).toHaveBeenCalledWith('c1', false))
  })
})
