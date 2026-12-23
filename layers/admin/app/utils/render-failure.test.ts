import { describe, expect, it } from 'vitest'
import { renderProblemsReason, type RenderProblem } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { BlockRow } from './block-tree'
import { failedBlockName, failedBlockTexts, renderFailureView } from './render-failure'

const t = catalogTranslate('en')

const DEFS: Record<string, SerializedBlock> = {
  prose: { name: 'prose', label: 'Text', fields: {} },
  columns: { name: 'columns', label: 'Columns', fields: {}, slots: ['left'] },
}

const ROWS: BlockRow[] = [
  { id: 'a', type: 'prose', props: {}, hidden: true },
  { id: 'b', type: 'prose', props: {} },
  { id: 'c', type: 'columns', props: {}, slots: { left: [{ id: 'd', type: 'prose', props: {} }] } },
]

const nameOf = failedBlockName(t, 'en', ROWS, DEFS)
const threw = (id: string, position: string, type = 'prose'): RenderProblem => ({ kind: 'error', type, id, position, message: 'props.items is undefined' })
const unreached = (id: string, position: string): RenderProblem => ({ ...threw(id, position), message: 'connect ECONNREFUSED 10.0.0.7', cause: 'source' })
const LAYOUT: RenderProblem = { kind: 'page', type: '', message: 'nav is undefined' }
const MEDIA: RenderProblem = { kind: 'request', type: 'media "m1"', message: 'fetch failed' }

interface Attempt { retried?: boolean, canRender?: boolean }
const entryOf = (problems: RenderProblem[], retried: boolean) => ({ error: renderProblemsReason('/a', problems), staleError: null, stale: retried, staleFailed: false })
const view = (problems: RenderProblem[], { retried = false, canRender = true }: Attempt = {}) => renderFailureView(t, entryOf(problems, retried), canRender, nameOf)

const FIX = {
  block: 'Hide the block (the page then shows without it) or correct its content, then publish again.',
  hide: 'Hide the block (the page then shows without it), then publish again.',
  layout: 'Choose another layout, then publish again.',
}

describe('what the editor says about a page its render left parts out of', () => {
  it('names the block by its label and its place in the form, and leads to it', () => {
    expect(view([threw('b', '1')])).toEqual({ rows: [{ key: 'block-0', id: 'b', name: '“Text” (position 2)', cause: 'Error in the block.' }], fix: FIX.block })
  })

  it('names the block and the slot a nested one sits in', () => {
    expect(view([threw('d', '2.left.1')])?.rows[0]?.name).toBe('“Text” (position 1 in “Columns”, Left)')
  })

  it('names only the type of a block the form does not hold, and leads nowhere', () => {
    expect(view([threw('gone', '4')])?.rows[0]).toEqual({ key: 'block-0', name: '“Text”', cause: 'Error in the block.' })
    expect(view([threw('gone', '4', 'newsFeed')])?.rows[0]?.name).toBe('“News Feed”')
  })

  it('never quotes the cause the server stored', () => {
    expect(JSON.stringify(view([threw('b', '1'), unreached('c', '2'), LAYOUT, MEDIA]))).not.toMatch(/ECONNREFUSED|props\.items|nav is|fetch failed|m1/)
  })

  it('lists every block, each with its own fix where they differ', () => {
    const rows = view([threw('b', '1'), threw('c', '2', 'columns'), threw('d', '2.left.1'), { kind: 'unknown', type: 'banner', id: 'x', position: '3' }])?.rows
    expect(rows?.map((row) => row.cause)).toEqual(['Error in the block.', 'Error in the block.', 'Error in the block.', 'Unknown block type.'])
    expect(rows?.map((row) => row.fix)).toEqual([FIX.block, FIX.block, FIX.block, FIX.hide])
  })

  it('says one fix once when it holds for every block', () => {
    const failure = view([threw('b', '1'), threw('c', '2', 'columns')])
    expect(failure?.fix).toBe(FIX.block)
    expect(failure?.rows.every((row) => row.fix === undefined)).toBe(true)
  })

  it('names no fix for a source that did not answer while the render is tried again', () => {
    expect(view([unreached('b', '1')], { retried: true })).toEqual({ rows: [{ key: 'block-0', id: 'b', name: '“Text” (position 2)', cause: 'Data source not reachable.' }] })
    expect(view([threw('b', '1')], { retried: true })?.fix).toBe(FIX.block)
  })

  it('offers to render again only to a person who may', () => {
    expect(view([unreached('b', '1')])?.fix).toBe('Hide the block (the page then shows without it), or render again once the data source is reachable.')
    expect(view([unreached('b', '1')], { canRender: false })?.fix).toBe(FIX.hide)
    expect(view([MEDIA])?.fix).toBe('Render again once the data source is reachable.')
    expect(view([MEDIA], { canRender: false })?.fix).toBe('Inform an administrator.')
  })

  it('names the layout, a failed request and the page itself', () => {
    expect(view([LAYOUT])).toEqual({ rows: [{ key: 'layout', cause: 'The layout could not be rendered.' }], fix: FIX.layout })
    expect(view([MEDIA, { ...MEDIA, type: 'media "m2"' }, { ...MEDIA, type: 'site settings' }])?.rows).toEqual([
      { key: 'media', name: 'Media of the page', cause: 'Data source not reachable.' },
      { key: 'site settings', name: 'Website settings', cause: 'Data source not reachable.' },
    ])
    expect(view([{ ...LAYOUT, cause: 'source' }])?.rows).toEqual([{ key: 'page', name: 'Page', cause: 'Data source not reachable.' }])
  })

  it('counts the parts a reason does not name', () => {
    expect(view(Array.from({ length: 12 }, () => threw('b', '1')))?.rows.at(-1)).toEqual({ key: 'others', cause: '2 more parts of the page could not be rendered. The causes are in the server log.' })
  })

  it('reads the last failed attempt rather than the delivery before it', () => {
    const entry = { error: renderProblemsReason('/a', [threw('c', '2', 'columns')]), staleError: renderProblemsReason('/a', [threw('b', '1')]), stale: true, staleFailed: true }
    expect(renderFailureView(t, entry, true, nameOf)?.rows.map((row) => row.id)).toEqual(['b'])
  })

  it('has nothing to say about any other failure', () => {
    const entry = { staleError: null, stale: false, staleFailed: false }
    expect(renderFailureView(t, { ...entry, error: 'renderer/nuxt: /a responded 404' }, true, nameOf)).toBeUndefined()
    expect(renderFailureView(t, { ...entry, error: null }, true, nameOf)).toBeUndefined()
  })
})

describe('what the editor says at a block a render failed on', () => {
  it('holds the cause and the fix by the id of the block', () => {
    expect([...failedBlockTexts(t, entryOf([threw('b', '1'), LAYOUT, unreached('d', '2.left.1')], true))]).toEqual([
      ['b', { cause: 'Error in the block.', fix: FIX.block }],
      ['d', { cause: 'Data source not reachable.' }],
    ])
  })

  it('is empty for a page without a failure', () => {
    expect(failedBlockTexts(t, null).size).toBe(0)
    expect(failedBlockTexts(t, { error: null, staleError: null, stale: false, staleFailed: false }).size).toBe(0)
  })
})
