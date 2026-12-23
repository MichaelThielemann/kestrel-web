import { describe, expect, it } from 'vitest'
import { renderProblemsReason, type RenderProblem } from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { BlockRow } from './block-tree'
import { failedBlockName, renderFailureNote } from './render-failure'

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
const threw = (id: string, position: string, type = 'prose'): RenderProblem => ({ kind: 'error', type, id, position, message: 'connect ECONNREFUSED 10.0.0.7' })
const note = (problems: RenderProblem[], publishedAt: number | null = 1) => renderFailureNote(t, { error: renderProblemsReason('/a', problems), publishedAt }, nameOf)

describe('what the editor says about a page its render left parts out of', () => {
  it('names the block by its label and its place in the form, where hidden blocks count', () => {
    expect(note([threw('b', '1')])).toBe('Block Text (position 2) failed to render; fix the block or remove it. The previous version stays online.')
  })

  it('names the block a nested one sits in', () => {
    expect(note([threw('d', '2.left.1')])).toContain('Block Text (position 1 in Columns, Left) failed to render')
  })

  it('names only the type of a block the form does not hold', () => {
    expect(note([threw('gone', '4')])).toContain('Block Text failed to render')
    expect(note([threw('gone', '4', 'newsFeed')])).toContain('Block News Feed failed to render')
  })

  it('never quotes the cause', () => {
    expect(note([threw('b', '1'), { kind: 'page', type: '', message: 'nav is undefined' }, { kind: 'request', type: 'media "m1"', message: 'fetch failed' }])).not.toMatch(/ECONNREFUSED|nav is|fetch failed|m1/)
  })

  it('names three blocks and counts what is left', () => {
    const text = note([threw('b', '1'), threw('c', '2', 'columns'), { kind: 'unknown', type: 'banner', id: 'x', position: '3' }, threw('d', '2.left.1'), { kind: 'request', type: 'media "m1"', message: 'x' }])
    expect(text).toContain('Block Banner is not available on this website; remove it.')
    expect(text).not.toContain('in Columns')
    expect(text).toContain('2 parts of the page could not be shown.')
  })

  it('says that a page never published is not online yet', () => {
    expect(note([threw('b', '1')], null)).toMatch(/is not online yet\.$/)
  })

  it('has nothing to say about any other failure', () => {
    expect(renderFailureNote(t, { error: 'renderer/nuxt: /a responded 404', publishedAt: 1 }, nameOf)).toBeUndefined()
    expect(renderFailureNote(t, { error: null, publishedAt: 1 }, nameOf)).toBeUndefined()
  })
})
