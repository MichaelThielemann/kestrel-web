import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { nextTick } from 'vue'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import type { BlockRow, BlockTreeCtx } from '../utils/block-tree'
import BlockTree from './BlockTree.vue'
import { keyboardFocus } from '../utils/__fixtures__/keyboard-focus'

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

const moreLabel = (n: number, name = 'Hero') => interpolate(en['blocks.more'], { n, name })
const movedMessage = (label: string, pos: number, total: number) =>
  interpolate(en['blocks.moved'], { label, pos, total })

async function firePointer(el: Element, type: string, init: { pointerId: number; clientY: number }): Promise<void> {
  el.dispatchEvent(new PointerEvent(type, { ...init, bubbles: true, cancelable: true }))
  await nextTick()
}

describe('BlockTree', () => {
  it('shows on a parent that a block inside lacks required fields, and reserves the menu room of every marked row', async () => {
    const gapNames = new Map([['c1a', 'Required field is empty: Heading.']])
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: nestedBlocks,
        selectedId: null,
        ctx: createCtx(),
        root: true,
        gapNames,
        gapIds: new Set(['c1', 'c1a']),
      },
    })
    const rows = wrapper.findAll('.block-tree__row')
    const marked = wrapper.findAll('.block-tree__row--marked')

    expect(wrapper.find('.block-tree__error-dot[data-tone="warning"]').attributes('aria-label')).toBe(
      en['blocks.gapsInside'],
    )
    expect(rows.length).toBeGreaterThan(marked.length)
    expect(marked).toHaveLength(2)
  })

  it('drops a drag when the blocks change under it, so no other block is moved', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
    })
    const grip = wrapper.findAll('.block-tree__handle')[0]!.element
    await firePointer(grip, 'pointerdown', { pointerId: 1, clientY: 0 })
    await firePointer(grip, 'pointermove', { pointerId: 1, clientY: 500 })
    await wrapper.setProps({ blocks: [flatBlocks[1]!, flatBlocks[0]!] })
    await firePointer(grip, 'pointerup', { pointerId: 1, clientY: 500 })
    expect(ctx.ops.reorder).not.toHaveBeenCalled()
  })

  it('heads the structure with its title, a help button and the add button, above the page row', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true },
    })
    const head = wrapper.get('.block-tree__head')
    expect(head.get('h2').text()).toBe(en['blocks.structureTitle'])
    expect(head.get('.ui-field-help').attributes('aria-label')).toBe(
      en['field.helpFor'].replace('{name}', en['blocks.structureTitle']),
    )
    const add = head.get('.block-tree__add-btn')
    expect(add.attributes('aria-label')).toBe(en['blocks.add'])
    expect(add.text()).toBe(en['blocks.addShort'])
    expect(wrapper.findAll('.block-tree__add-btn')).toHaveLength(1)
    expect(head.element.nextElementSibling).toBe(wrapper.get('.block-tree__root').element)
  })

  it('keeps the head of a read-only structure, without the add button', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true, readonly: true },
    })
    expect(wrapper.get('.block-tree__head h2').text()).toBe(en['blocks.structureTitle'])
    expect(wrapper.find('.block-tree__head .block-tree__add-btn').exists()).toBe(false)
  })

  it('gives a block with exactly one slot no slot row: its children hang directly below and the add button sits on its row', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx, root: true },
    })
    expect(wrapper.find('.block-tree__group').exists()).toBe(false)
    expect(wrapper.find('.block-tree__slot-label').exists()).toBe(false)
    const rowAdd = wrapper.get('[data-block-id="c1"] .block-tree__row .block-tree__add-btn')
    expect(rowAdd.attributes('aria-label')).toBe(interpolate(en['blocks.addToBlock'], { name: 'Container' }))
    expect(wrapper.find('[data-block-id="c1a"] .block-tree__row .block-tree__add-btn').exists()).toBe(false)
    expect(wrapper.get('.block-tree__list:has(> [data-block-id="c1a"])').attributes('style')).toContain(
      '--block-tree-depth: 1',
    )
  })

  it('marks a block the last render failed on in words, and the block around it', async () => {
    const failedBlocks = new Map([
      [
        'c1a',
        {
          mark: en['blocks.renderFailed'],
          message: interpolate(en['blocks.renderFailedCause'], { cause: en['editorStatus.failure.block'] }),
          fix: en['editorStatus.failure.fixBlock'],
        },
      ],
    ])
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx: createCtx(), root: true, failedBlocks },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('[data-block-id="c1a"] .block-tree__error-icon').attributes('aria-label')).toBe(
      en['blocks.renderFailed'],
    )
    expect(wrapper.get('[data-block-id="c1"] > .block-tree__row .block-tree__error-dot').attributes('aria-label')).toBe(
      en['blocks.renderFailedInside'],
    )
  })

  it('says in its head how many failures of the page no block is marked for', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true, unmarkedFailures: 15 },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('.block-tree__unmarked').text()).toBe(en['blocks.renderFailedUnmarked'].replace('{count}', '15'))
    await wrapper.setProps({ unmarkedFailures: 0 })
    expect(wrapper.find('.block-tree__unmarked').exists()).toBe(false)
  })

  it('shows a problem of the input before a failed render', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: flatBlocks,
        selectedId: null,
        ctx: createCtx(),
        root: true,
        errorIds: new Set(['b1']),
        errorMessages: new Map([['b1', ['x']]]),
        failedBlocks: new Map([['b1', { mark: 'y', message: 'y' }]]),
      },
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.findAll('.block-tree__error-icon').map((icon) => icon.attributes('aria-label'))).toEqual([
      en['blocks.hasProblems'],
    ])
  })

  it('adds into the only slot of a block through the picker', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await wrapper.get('[data-block-id="c1"] .block-tree__row .block-tree__add-btn').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.block-picker-item__pick')).not.toBeNull())
    document.body.querySelector<HTMLButtonElement>('.block-picker-item__pick')?.click()
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(ctx.ops.add).toHaveBeenCalledWith('c1', 'items', expect.any(String))
  })

  it('gives a block with several slots a group row for each, with the declared label and an add button', async () => {
    const ctx = createCtx()
    ctx.byName = {
      ...ctx.byName,
      columns: {
        name: 'columns',
        label: 'Columns',
        slots: ['left', 'right', 'default'],
        slotLabels: { left: { en: 'Left column', de: 'Linke Spalte' } },
        fields: {},
      },
    }
    const blocks: BlockRow[] = [{ id: 'k1', type: 'columns', props: {}, slots: {} }]
    const wrapper = await mountSuspended(BlockTree, { props: { blocks, selectedId: null, ctx, root: true } })
    expect(wrapper.findAll('.block-tree__slot-label').map((w) => w.text())).toEqual(['Left column', 'Right', 'Content'])
    const groupAdds = wrapper.findAll('.block-tree__group .block-tree__add-btn').map((w) => w.attributes('aria-label'))
    expect(groupAdds).toEqual([
      interpolate(en['blocks.addInto'], { slot: 'Left column' }),
      interpolate(en['blocks.addInto'], { slot: 'Right' }),
      interpolate(en['blocks.addInto'], { slot: 'Content' }),
    ])
    expect(wrapper.find('[data-block-id="k1"] .block-tree__row .block-tree__add-btn').exists()).toBe(false)
    const toggle = wrapper.get('[data-block-id="k1"] .block-tree__toggle')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await toggle.trigger('click')
    expect(wrapper.find('.block-tree__group').exists()).toBe(false)
  })

  it('shows the icon the block definition names, and a grid icon for a block without one', async () => {
    const ctx = createCtx()
    ctx.byName = { ...ctx.byName, hero: { ...heroBlock, icon: 'image' } }
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: [flatBlocks[0]!, { id: 'c9', type: 'container', props: {} }],
        selectedId: null,
        ctx,
        root: true,
      },
    })
    expect(wrapper.findAll('.block-tree__type-icon').map((icon) => icon.attributes('data-icon'))).toEqual([
      'image',
      'layout-grid',
    ])
  })

  it('renders a node per block, labelled from the block definition', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
    })
    const labels = wrapper.findAll('.block-tree__node-name').map((w) => w.text())
    expect(labels).toEqual(['Hero', 'Hero'])
  })

  it('names a block without a label by its humanized type', async () => {
    const ctx = createCtx()
    ctx.byName = {}
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: [{ id: 'b9', type: 'call_to_action', props: {} }], selectedId: null, ctx, root: true },
    })
    expect(wrapper.findAll('.block-tree__node-name').map((w) => w.text())).toEqual(['Call to action'])
  })

  it('shows the alias or the start of the first text prop under the type and puts it in the accessible names', async () => {
    const ctx = createCtx()
    ctx.byName = {
      ...ctx.byName,
      text: {
        name: 'text',
        label: 'Text',
        fields: {
          heading: { type: 'text', required: false, unique: false },
          body: { type: 'richtext', required: false, unique: false },
        },
      },
    }
    const blocks: BlockRow[] = [
      { id: 't1', type: 'text', alias: 'Intro', props: { heading: 'Ignored' } },
      { id: 't2', type: 'text', props: { heading: '', body: '<p>Fresh <b>spring</b> offers</p>' } },
      { id: 't3', type: 'text', props: {} },
    ]
    const wrapper = await mountSuspended(BlockTree, { props: { blocks, selectedId: null, ctx, root: true } })

    expect(wrapper.findAll('.block-tree__node-name').map((w) => w.text())).toEqual(['Text', 'Text', 'Text'])
    expect(wrapper.findAll('.block-tree__node-excerpt').map((w) => w.text())).toEqual(['Intro', 'Fresh spring offers'])
    expect(wrapper.findAll('.block-tree__node-excerpt').map((w) => w.attributes('title'))).toEqual([
      undefined,
      undefined,
    ])
    expect(wrapper.find(`button[aria-label="${moreLabel(1, 'Text – Intro')}"]`).exists()).toBe(true)
    expect(wrapper.find(`button[aria-label="${moreLabel(2, 'Text – Fresh spring offers')}"]`).exists()).toBe(true)
    expect(wrapper.find(`button[aria-label="${moreLabel(3, 'Text')}"]`).exists()).toBe(true)
  })

  it('offers the full text of a shortened excerpt in a tooltip on the row', async () => {
    const ctx = createCtx()
    ctx.byName = {
      ...ctx.byName,
      text: { name: 'text', label: 'Text', fields: { heading: { type: 'text', required: false, unique: false } } },
    }
    const long = 'The quick brown fox jumps over the lazy dog again and again'
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: [{ id: 't1', type: 'text', props: { heading: long } }], selectedId: null, ctx, root: true },
      attachTo: document.body,
    })

    const excerpt = wrapper.get('.block-tree__node-excerpt')
    expect(excerpt.text()).toBe('The quick brown fox jumps over the lazy…')
    expect(excerpt.attributes('title')).toBeUndefined()
    await keyboardFocus(wrapper.get('.block-tree__node-label'))
    await vi.waitFor(() => expect(document.body.querySelector('.ui-tooltip')?.textContent).toContain(long))
    wrapper.unmount()
  })

  it("reads only this browser's copy when the picker opens and pastes from the picker through the clipboard", async () => {
    const ctx = createCtx()
    ctx.clipboard.count = 1
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })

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
    const ctx = {
      ...createCtx(),
      keptBlocks: new Map([
        ['b2', 'edited' as const],
        ['c1a', 'container' as const],
      ]),
    }
    const flat = await mountSuspended(BlockTree, { props: { blocks: flatBlocks, selectedId: null, ctx, root: true } })
    const marks = flat.findAll('.block-tree__kept')
    expect(marks).toHaveLength(1)
    expect(flat.find('[data-block-id="b2"] .block-tree__kept').text()).toBe(en['editor.conflictBlockKeptMarker'])
    expect(flat.find('[data-block-id="b2"] .block-tree__kept').attributes('title')).toBeUndefined()
    expect(flat.find('[data-block-id="b2"] .block-tree__node-label').text()).toContain(
      en['editor.conflictBlockKeptHintEdited'],
    )
    const nested = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx, root: true },
    })
    expect(nested.findAll('.block-tree__kept')).toHaveLength(1)
    expect(nested.find('[data-block-id="c1a"] .block-tree__kept').exists()).toBe(true)
    expect(nested.find('[data-block-id="c1a"] .block-tree__node-label').text()).toContain(
      en['editor.conflictBlockKeptHintContainer'],
    )
  })

  it('renders a nested tree for a block with slots', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx, root: true },
    })
    const nestedTrees = wrapper.findAllComponents(BlockTree)
    expect(nestedTrees.length).toBeGreaterThanOrEqual(1)
    expect(wrapper.findAll('.block-tree__node-name').map((w) => w.text())).toEqual(['Container', 'Hero'])
  })

  it('marks the page root selected until a block is picked by click, and reflects that back as aria-pressed', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
    })
    expect(wrapper.get('.block-tree__root').attributes('aria-pressed')).toBe('true')

    await wrapper.get('.block-tree__node-label').trigger('click')
    expect(ctx.ops.select).toHaveBeenCalledWith('b1')

    await wrapper.setProps({ selectedId: 'b1' })
    expect(wrapper.get('.block-tree__root').attributes('aria-pressed')).toBe('false')
    const nodeButtons = wrapper.findAll('.block-tree__node-label')
    expect(nodeButtons[0]!.attributes('aria-pressed')).toBe('true')
    expect(nodeButtons[1]!.attributes('aria-pressed')).toBe('false')
  })

  it('draws the page root as a row of the tree, selected the same way as a block row', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true },
    })
    const root = wrapper.get('.block-tree__root')
    const block = () => wrapper.get('[data-block-id="b1"] .block-tree__row')
    expect(root.classes()).toContain('block-tree__row')
    expect(root.classes()).toContain('block-tree__row--selected')
    expect(block().classes()).not.toContain('block-tree__row--selected')

    await wrapper.setProps({ selectedId: 'b1' })
    expect(root.classes()).not.toContain('block-tree__row--selected')
    expect(block().classes()).toContain('block-tree__row--selected')
  })

  it('selects the page root by clicking it', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: 'b1', ctx, root: true },
    })
    await wrapper.get('.block-tree__root').trigger('click')
    expect(ctx.ops.select).toHaveBeenCalledWith(null)
  })

  async function rowMenu(
    wrapper: { get(selector: string): { trigger(event: string): Promise<void> } },
    n: number,
    name = 'Hero',
  ): Promise<HTMLElement[]> {
    await wrapper.get(`button[aria-label="${moreLabel(n, name)}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    return [...document.querySelectorAll<HTMLElement>('.ui-menu__item')]
  }

  it('draws the icon of every entry of the row menu', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const items = await rowMenu(wrapper, 1)
    expect(items.map((item) => item.querySelector('svg')?.getAttribute('data-icon'))).toEqual([
      'copy',
      'clipboard',
      'clipboard-paste',
      'arrow-up',
      'arrow-down',
      'trash',
    ])
  })

  it('moves a block from its row menu, without inline arrows and without dragging', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.find('.block-tree__actions > button').exists()).toBe(false)

    const first = await rowMenu(wrapper, 1)
    first.find((item) => item.textContent === en['blocks.menuMoveDown'])!.click()
    await vi.waitFor(() => expect(ctx.ops.move).toHaveBeenCalledWith('b1', 1))
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).toBeNull())

    const second = await rowMenu(wrapper, 2)
    second.find((item) => item.textContent === en['blocks.menuMoveUp'])!.click()
    await vi.waitFor(() => expect(ctx.ops.move).toHaveBeenCalledWith('b2', -1))
  })

  it('disables Move up on the first block and Move down on the last block in the row menu', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const first = await rowMenu(wrapper, 1)
    const up = first.find((item) => item.textContent === en['blocks.menuMoveUp'])!
    const down = first.find((item) => item.textContent === en['blocks.menuMoveDown'])!
    expect(up.hasAttribute('data-disabled') || up.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(down.hasAttribute('data-disabled') || down.getAttribute('aria-disabled') === 'true').toBe(false)
  })

  it('disables Move down on the last block in its row menu', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx: createCtx(), root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const last = await rowMenu(wrapper, 2)
    const up = last.find((item) => item.textContent === en['blocks.menuMoveUp'])!
    const down = last.find((item) => item.textContent === en['blocks.menuMoveDown'])!
    expect(down.hasAttribute('data-disabled') || down.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(up.hasAttribute('data-disabled') || up.getAttribute('aria-disabled') === 'true').toBe(false)
  })

  it('gives the "more actions" trigger an accessible name from the i18n table', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
    })
    expect(wrapper.get(`button[aria-label="${moreLabel(1)}"]`)).toBeTruthy()
  })

  it('keeps every interactive control reachable by Tab', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
    })
    const buttons = wrapper.findAll('button')
    expect(buttons.length).toBeGreaterThan(0)
    for (const button of buttons) {
      expect(button.attributes('tabindex')).toBeUndefined()
    }
  })

  it('announces the new position through ctx.announce when a block is moved from its menu', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const items = await rowMenu(wrapper, 1)
    items.find((item) => item.textContent === en['blocks.menuMoveDown'])!.click()
    await vi.waitFor(() => expect(ctx.announce).toHaveBeenCalledWith(movedMessage('Hero', 2, 2)))
  })

  it('names the mark of a block by its empty places', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: nestedBlocks,
        selectedId: null,
        ctx: createCtx(),
        root: true,
        errorIds: new Set(['c1', 'c1a']),
        errorMessages: new Map([['c1a', ['Required fields are empty: Heading.']]]),
        markNames: new Map([['c1a', 'Required fields are empty: Heading.']]),
      },
    })

    expect(wrapper.findAll('.block-tree__error-icon').map((icon) => icon.attributes('aria-label'))).toEqual([
      'Required fields are empty: Heading.',
    ])
  })

  it('marks a block that directly has a validation error: styling class, aria-invalid, and an icon with an accessible name', async () => {
    const ctx = createCtx()
    const errorMessages = new Map([['b1', ['Heading is required.']]])
    const errorIds = new Set(['b1'])
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true, errorIds, errorMessages },
    })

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
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx, root: true, errorIds, errorMessages },
    })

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
      const wrapper = await mountSuspended(BlockTree, {
        props: { blocks: nestedBlocks, selectedId: null, ctx, root: true, focusRequest: null },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await wrapper.setProps({ focusRequest: { id: 'c1a' } })
      expect(document.activeElement).toBe(wrapper.get('[data-block-id="c1a"] .block-tree__node-label').element)
    })

    it('re-focuses the same block on a repeated focusRequest for it', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, {
        props: { blocks: flatBlocks, selectedId: null, ctx, root: true, focusRequest: null },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await wrapper.setProps({ focusRequest: { id: 'b1' } })
      document.querySelector<HTMLElement>('[data-block-id="b2"] .block-tree__node-label')?.focus()
      await wrapper.setProps({ focusRequest: { id: 'b1' } })
      expect(document.activeElement).toBe(wrapper.get('[data-block-id="b1"] .block-tree__node-label').element)
    })

    it('ignores a focusRequest for an id that is not in the tree', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, {
        props: { blocks: flatBlocks, selectedId: null, ctx, root: true, focusRequest: null },
        attachTo: document.body,
      })
      onTestFinished(() => wrapper.unmount())
      await wrapper.setProps({ focusRequest: { id: 'missing' } })
      expect(document.activeElement).not.toBe(wrapper.get('[data-block-id="b1"] .block-tree__node-label').element)
      expect(document.activeElement).not.toBe(wrapper.get('[data-block-id="b2"] .block-tree__node-label').element)
    })
  })

  it('gives each row a pointer-driven drag handle that is hidden from the accessibility tree and disables touch scrolling', async () => {
    const ctx = createCtx()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
    })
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
      const wrapper = await mountSuspended(BlockTree, {
        props: { blocks: threeBlocks, selectedId: null, ctx, root: true },
      })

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

    it('draws no drop line while the pointer is over the dragged row, so the line never rides on its text', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, {
        props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
      })

      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function mockRect(this: HTMLElement) {
        const index = Array.from(this.parentElement?.children ?? []).indexOf(this)
        const top = index * 40
        return { top, bottom: top + 40, height: 40, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }
      })

      const handle = wrapper.findAll('.block-tree__handle')[0]!
      await firePointer(handle.element, 'pointerdown', { pointerId: 1, clientY: 10 })
      expect(wrapper.find('.block-tree__indicator').exists()).toBe(false)
      await firePointer(handle.element, 'pointermove', { pointerId: 1, clientY: 15 })
      expect(wrapper.find('.block-tree__indicator').exists()).toBe(false)
      await firePointer(handle.element, 'pointercancel', { pointerId: 1, clientY: 15 })
    })

    it('does not reorder when the pointer is released back over the source row', async () => {
      const ctx = createCtx()
      const wrapper = await mountSuspended(BlockTree, {
        props: { blocks: flatBlocks, selectedId: null, ctx, root: true },
      })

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
    {
      id: 'c1',
      type: 'container',
      props: {},
      hidden: true,
      slots: { items: [{ id: 'c1a', type: 'hero', props: {} }] },
    },
    { id: 'b2', type: 'hero', props: {} },
  ]

  async function menuItems(
    wrapper: { get(selector: string): { trigger(event: string): Promise<void> } },
    n: number,
    name: string,
  ): Promise<HTMLElement[]> {
    await wrapper.get(`button[aria-label="${moreLabel(n, name)}"]`).trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.ui-menu')).not.toBeNull())
    return [...document.querySelectorAll<HTMLElement>('.ui-menu__item')]
  }

  it('marks a hidden block with an eye-off icon and the word Off, which name the state, not by colour alone', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: null, ctx: createCtx(), root: true },
    })
    const label = wrapper.get('[data-block-id="c1"] .block-tree__node-label')
    expect(label.classes()).toContain('block-tree__node-label--hidden')
    const icon = label.get('.block-tree__hidden-icon')
    expect(icon.attributes('data-icon')).toBe('eye-off')
    expect(icon.attributes('role')).toBe('img')
    expect(icon.attributes('aria-label')).toBe(en['blocks.hiddenMarker'])
    expect(label.get('.block-tree__hidden-word').text()).toBe(en['blocks.hiddenOff'])
    expect(wrapper.get('[data-block-id="b2"] .block-tree__node-label').classes()).not.toContain(
      'block-tree__node-label--hidden',
    )
    expect(wrapper.find('[data-block-id="b2"] .block-tree__hidden-icon').exists()).toBe(false)
  })

  it('marks the children of a hidden block with words for a screen reader, without the icon', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: null, ctx: createCtx(), root: true },
    })
    const child = wrapper.get('[data-block-id="c1a"] .block-tree__node-label')
    expect(child.classes()).toContain('block-tree__node-label--hidden-parent')
    expect(child.classes()).not.toContain('block-tree__node-label--hidden')
    expect(child.find('.block-tree__hidden-icon').exists()).toBe(false)
    expect(child.get('.block-tree__sr-only').text()).toBe(en['blocks.hiddenWithParent'])
  })

  it('keeps the selection line and the eye-off icon on a hidden block that is selected', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: 'c1', ctx: createCtx(), root: true },
    })
    const label = wrapper.get('[data-block-id="c1"] .block-tree__node-label')
    expect(label.classes()).toEqual(
      expect.arrayContaining(['block-tree__node-label--selected', 'block-tree__node-label--hidden']),
    )
    expect(label.attributes('aria-pressed')).toBe('true')
    expect(label.find('.block-tree__hidden-icon').exists()).toBe(true)
  })

  it('offers Hide in the row menu where blocks can be hidden, and hides through ctx.ops.setHidden', async () => {
    const ctx = createCtx()
    ctx.hideable = true
    ctx.ops.setHidden = vi.fn()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const shown = await menuItems(wrapper, 2, 'Hero')
    expect(shown.map((item) => item.textContent)).toEqual([
      en['blocks.menuDuplicate'],
      en['blocks.menuCopy'],
      en['blocks.menuPaste'],
      en['blocks.menuMoveUp'],
      en['blocks.menuMoveDown'],
      en['blocks.menuHide'],
      en['blocks.menuRemove'],
    ])
    shown[5]!.click()
    await vi.waitFor(() => expect(ctx.ops.setHidden).toHaveBeenCalledWith('b2', true))
  })

  it('offers Show for a hidden block', async () => {
    const ctx = createCtx()
    ctx.hideable = true
    ctx.ops.setHidden = vi.fn()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const items = await menuItems(wrapper, 1, 'Container')
    const show = items.find((item) => item.textContent === en['blocks.menuShow'])
    expect(show).toBeDefined()
    show!.click()
    await vi.waitFor(() => expect(ctx.ops.setHidden).toHaveBeenCalledWith('c1', false))
  })

  it('offers no Hide for a visible block where blocks cannot be hidden', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: null, ctx: createCtx(), root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const items = (await menuItems(wrapper, 2, 'Hero')).map((item) => item.textContent)
    expect(items).not.toContain(en['blocks.menuHide'])
    expect(items).not.toContain(en['blocks.menuShow'])
  })

  it('still offers Show for a hidden block where blocks cannot be hidden, so the block is never stuck', async () => {
    const ctx = createCtx()
    ctx.ops.setHidden = vi.fn()
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: hiddenNested, selectedId: null, ctx, root: true },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    const items = await menuItems(wrapper, 1, 'Container')
    expect(items.map((item) => item.textContent)).not.toContain(en['blocks.menuHide'])
    const show = items.find((item) => item.textContent === en['blocks.menuShow'])
    expect(show).toBeDefined()
    show!.click()
    await vi.waitFor(() => expect(ctx.ops.setHidden).toHaveBeenCalledWith('c1', false))
  })
})

describe('BlockTree folding', () => {
  const toggleOf = (
    wrapper: {
      get(selector: string): {
        attributes(name: string): string | undefined
        trigger(event: string, init?: object): Promise<void>
      }
    },
    id: string,
  ) => wrapper.get(`[data-block-id="${id}"] .block-tree__toggle`)

  it('shows a chevron only for a block that holds blocks, and folds and unfolds its children', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: [...nestedBlocks, { id: 'b9', type: 'hero', props: {} }],
        selectedId: null,
        ctx: createCtx(),
        root: true,
      },
    })
    expect(wrapper.findAll('.block-tree__toggle')).toHaveLength(1)
    expect(toggleOf(wrapper, 'c1').attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('[data-block-id="c1a"]').exists()).toBe(true)

    await toggleOf(wrapper, 'c1').trigger('click')
    expect(toggleOf(wrapper, 'c1').attributes('aria-expanded')).toBe('false')
    expect(toggleOf(wrapper, 'c1').attributes('aria-label')).toBe(
      interpolate(en['blocks.expand'], { name: 'Container' }),
    )
    expect(wrapper.find('[data-block-id="c1a"]').exists()).toBe(false)
    expect(wrapper.get('[data-block-id="c1"] .block-tree__node-label').attributes('aria-expanded')).toBe('false')

    await toggleOf(wrapper, 'c1').trigger('click')
    expect(wrapper.find('[data-block-id="c1a"]').exists()).toBe(true)
  })

  it('keeps the error dot on a folded block whose child has an error', async () => {
    const errorMessages = new Map([['c1a', ['Heading is required.']]])
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: nestedBlocks,
        selectedId: null,
        ctx: createCtx(),
        root: true,
        errorIds: new Set(['c1', 'c1a']),
        errorMessages,
      },
    })
    await toggleOf(wrapper, 'c1').trigger('click')
    expect(wrapper.find('[data-block-id="c1a"]').exists()).toBe(false)
    expect(wrapper.find('[data-block-id="c1"] .block-tree__error-dot').exists()).toBe(true)
  })

  it('opens the holders of a block that gets selected or focused', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: { blocks: nestedBlocks, selectedId: null, ctx: createCtx(), root: true, focusRequest: null },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await toggleOf(wrapper, 'c1').trigger('click')
    expect(wrapper.find('[data-block-id="c1a"]').exists()).toBe(false)

    await wrapper.setProps({ selectedId: 'c1a' })
    expect(wrapper.find('[data-block-id="c1a"]').exists()).toBe(true)

    await wrapper.setProps({ selectedId: null })
    await toggleOf(wrapper, 'c1').trigger('click')
    await wrapper.setProps({ focusRequest: { id: 'c1a' } })
    expect(document.activeElement).toBe(wrapper.get('[data-block-id="c1a"] .block-tree__node-label').element)
  })

  it('moves focus with the arrow keys and folds and unfolds with Left and Right', async () => {
    const wrapper = await mountSuspended(BlockTree, {
      props: {
        blocks: [...nestedBlocks, { id: 'b9', type: 'hero', props: {} }],
        selectedId: null,
        ctx: createCtx(),
        root: true,
      },
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    const label = (id: string) => wrapper.get(`[data-block-id="${id}"] .block-tree__node-label`)
    const press = async (id: string, key: string) => {
      await label(id).trigger('keydown', { key })
    }

    document.querySelector<HTMLElement>('[data-block-id="c1"] .block-tree__node-label')?.focus()
    await press('c1', 'ArrowDown')
    expect(document.activeElement).toBe(label('c1a').element)
    await press('c1a', 'ArrowLeft')
    expect(document.activeElement).toBe(label('c1').element)
    await press('c1', 'ArrowDown')
    await press('c1a', 'ArrowDown')
    expect(document.activeElement).toBe(label('b9').element)
    await press('b9', 'ArrowUp')
    await press('c1a', 'ArrowUp')
    expect(document.activeElement).toBe(label('c1').element)

    await press('c1', 'ArrowLeft')
    expect(label('c1').attributes('aria-expanded')).toBe('false')
    await press('c1', 'ArrowRight')
    expect(label('c1').attributes('aria-expanded')).toBe('true')
    await press('c1', 'ArrowRight')
    expect(document.activeElement).toBe(label('c1a').element)
  })
})
