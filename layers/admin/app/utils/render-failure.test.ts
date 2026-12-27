import { describe, expect, it } from 'vitest'
import {
  MISSING_DATA_CODES,
  renderProblemsReason,
  type RenderProblem,
} from '@michaelthielemann/kestrel-renderer-nuxt/static-marker'
import type { SerializedBlock } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { BlockRow } from './block-tree'
import {
  failedBlockName,
  failedBlockTexts,
  offersRender,
  renderFailedText,
  renderFailureView,
  repairStep,
  staysFailed,
  unmarkedFailures,
  type FailureOptions,
} from './render-failure'

const t = catalogTranslate('en')

const DEFS: Record<string, SerializedBlock> = {
  prose: {
    name: 'prose',
    label: 'Text',
    fields: { body: { type: 'richtext', label: 'Body', required: false, unique: false } },
  },
  columns: { name: 'columns', label: 'Columns', fields: {}, slots: ['left'] },
}

const ROWS: BlockRow[] = [
  { id: 'a', type: 'prose', props: {}, hidden: true },
  { id: 'b', type: 'prose', props: {} },
  { id: 'c', type: 'columns', props: {}, slots: { left: [{ id: 'd', type: 'prose', props: {} }] } },
]

const nameOf = failedBlockName(t, 'en', ROWS, DEFS)
const threw = (id: string, position: string, type = 'prose'): RenderProblem => ({
  kind: 'error',
  type,
  id,
  position,
  code: 'TypeError',
})
const unreached = (id: string, position: string): RenderProblem => ({
  ...threw(id, position),
  code: 'ECONNREFUSED',
  cause: 'source',
})
const UNKNOWN: RenderProblem = { kind: 'unknown', type: 'banner', id: 'x', position: '3' }
const LAYOUT: RenderProblem = { kind: 'page', part: 'layout', type: '', code: 'TypeError' }
const TEXT: RenderProblem = {
  kind: 'text',
  type: 'prose',
  id: 'b',
  position: '1',
  field: '/body',
  code: 'markup-too-deep',
}
const PAGE_TEXT: RenderProblem = { kind: 'text', type: '', field: '/intro', code: 'frames-too-complex' }
const HEAD: RenderProblem = { ...LAYOUT, part: 'head' }
const OUTSIDE: RenderProblem = { kind: 'page', type: '', code: 'TypeError' }
const MEDIA: RenderProblem = { kind: 'request', type: 'media "m1"', code: 'HTTP 500' }

interface Attempt extends Partial<FailureOptions> {
  retried?: boolean
}
const optionsOf = ({ retry = true, log = true, step = 'save', textName }: Attempt): FailureOptions => ({
  retry,
  log,
  step,
  ...(textName === undefined ? {} : { textName }),
})
const entryOf = (problems: RenderProblem[], retried: boolean) => ({
  error: renderProblemsReason('/a', problems),
  staleError: null,
  stale: retried,
  staleFailed: false,
})
const view = (problems: RenderProblem[], attempt: Attempt = {}) =>
  renderFailureView(t, entryOf(problems, attempt.retried === true), optionsOf(attempt), nameOf)

const FIX = {
  block: 'Hide the block (the page then shows without it) or correct its content, then save.',
  blockRender:
    'Hide the block (the page then shows without it) or correct its content, then save. Or render page again once the error is repaired.',
  hide: 'Hide the block (the page then shows without it), then save.',
  layout: 'Choose another layout, then save.',
}
const FIX_SOURCE =
  'Render page again once the data source is reachable. Or hide the block (the page then shows without it), then save.'
const IN_LOG = 'The cause is in the server log.'

describe('what the editor says about a page its render left parts out of', () => {
  it('names the block by its label and its place in the form, and leads to it', () => {
    expect(view([threw('b', '1')])).toEqual({
      rows: [{ key: 'block-0', id: 'b', name: '“Text” (position 2)', cause: 'Error in the block.' }],
      where: IN_LOG,
      fix: FIX.blockRender,
    })
  })

  it('names the block and the slot a nested one sits in', () => {
    expect(view([threw('d', '2.left.1')])?.rows[0]?.name).toBe('“Text” (position 1 in “Columns”, Left)')
  })

  it('names only the type of a block the form does not hold, and leads nowhere', () => {
    expect(view([threw('gone', '4')])?.rows[0]).toEqual({
      key: 'block-0',
      name: '“Text”',
      cause: 'Error in the block.',
    })
    expect(view([threw('gone', '4', 'newsFeed')])?.rows[0]?.name).toBe('“News Feed”')
  })

  it('never quotes the cause the server stored', () => {
    expect(JSON.stringify(view([threw('b', '1'), unreached('c', '2'), LAYOUT, MEDIA]))).not.toMatch(
      /ECONNREFUSED|props\.items|nav is|fetch failed|m1/,
    )
  })

  it('says where the cause of an error is found: the server log for an administrator, an administrator for anyone else', () => {
    expect(view([threw('b', '1')], { log: false })?.where).toBe('An administrator can look up the cause.')
    expect(view([threw('b', '1'), threw('d', '2.left.1')])?.where).toBe('The causes are in the server log.')
    expect(view([LAYOUT])?.where).toBe(IN_LOG)
    expect(view([unreached('b', '1'), UNKNOWN])?.where).toBeUndefined()
  })

  it('lists every block, each with its own fix where they differ', () => {
    const rows = view([threw('b', '1'), threw('c', '2', 'columns'), threw('d', '2.left.1'), UNKNOWN])?.rows
    expect(rows?.map((row) => row.cause)).toEqual([
      'Error in the block.',
      'Error in the block.',
      'Error in the block.',
      'Unknown block type.',
    ])
    expect(rows?.map((row) => row.fix)).toEqual([FIX.block, FIX.block, FIX.block, FIX.hide])
  })

  it('says one fix once when it holds for every block', () => {
    const failure = view([threw('b', '1'), threw('c', '2', 'columns')])
    expect(failure?.fix).toBe(FIX.blockRender)
    expect(failure?.rows.every((row) => row.fix === undefined)).toBe(true)
  })

  it.each([
    ['save', 'then save.'],
    ['publishCopy', 'then save and publish the working copy.'],
    ['handOver', 'then save and have another person publish the working copy.'],
  ] as const)('ends the fix with the step the header offers: %s', (step, ending) => {
    expect(view([threw('b', '1')], { step, retry: false })?.fix).toBe(
      `Hide the block (the page then shows without it) or correct its content, ${ending}`,
    )
    expect(view([UNKNOWN], { step })?.fix).toBe(`Hide the block (the page then shows without it), ${ending}`)
    expect(view([LAYOUT], { step })?.fix).toBe(`Choose another layout, ${ending}`)
  })

  it('names an administrator to a person who may not change the page', () => {
    expect(view([threw('b', '1'), LAYOUT], { step: 'none' })?.fix).toBe('Inform an administrator.')
    expect(view([threw('b', '1')], { step: 'none', retry: false })?.fix).toBe('Inform an administrator.')
  })

  it('names no fix for a source that did not answer while the render is tried again', () => {
    expect(view([unreached('b', '1')], { retried: true })).toEqual({
      rows: [{ key: 'block-0', id: 'b', name: '“Text” (position 2)', cause: 'Data source not reachable.' }],
    })
    expect(view([threw('b', '1')], { retried: true })?.fix).toBe(FIX.block)
  })

  it('offers to render again only to a person who may', () => {
    expect(view([unreached('b', '1')])?.fix).toBe(FIX_SOURCE)
    expect(view([unreached('b', '1')], { retry: false })?.fix).toBe(FIX.hide)
    expect(view([MEDIA])?.fix).toBe('Render page again once the data source is reachable.')
    expect(view([MEDIA], { retry: false })?.fix).toBe('Inform an administrator.')
    expect(view([threw('b', '1')], { retry: false })?.fix).toBe(FIX.block)
  })

  it('names rendering again wherever it is offered, also where the reason names no part', () => {
    const counted = {
      ...entryOf([], false),
      error:
        'renderer/nuxt: /about rendered without 2 part(s) of the page (blocks that threw or have no component in app/blocks/, or data that failed to load); the server log names them',
    }
    expect(renderFailureView(t, counted, optionsOf({}), nameOf)?.fix).toBe(
      'Render page again once the error is repaired.',
    )
    expect(renderFailureView(t, counted, optionsOf({ retry: false }), nameOf)?.fix).toBeUndefined()
    expect(view([threw('b', '1')], { step: 'none' })?.fix).toBe('Render page again once the error is repaired.')
  })

  it('does not name rendering again where another part of the page keeps it from helping', () => {
    expect(view([unreached('b', '1'), UNKNOWN])?.fix).toBe(FIX.hide)
    expect(view([MEDIA, LAYOUT])?.rows.map((row) => row.fix)).toEqual([FIX.layout, undefined])
  })

  it('names the layout, a failed request and the page itself', () => {
    expect(view([LAYOUT])).toEqual({
      rows: [{ key: 'layout', cause: 'The layout could not be rendered.' }],
      where: IN_LOG,
      fix: FIX.layout,
    })
    expect(
      view([
        MEDIA,
        { ...MEDIA, type: 'media "m2"' },
        { ...MEDIA, type: 'site settings' },
        { ...MEDIA, type: 'data "team"' },
        { ...MEDIA, type: 'data "departments"' },
      ])?.rows,
    ).toEqual([
      { key: 'media', name: 'Media of the page', cause: 'Data source not reachable.' },
      { key: 'site settings', name: 'Website settings', cause: 'Data source not reachable.' },
      { key: 'data team', name: 'Data of the collection “Team”', cause: 'Data source not reachable.' },
      { key: 'data departments', name: 'Data of the collection “Departments”', cause: 'Data source not reachable.' },
    ])
    expect(view([{ ...LAYOUT, cause: 'source' }])?.rows).toEqual([
      { key: 'page', name: 'Page', cause: 'Data source not reachable.' },
    ])
  })

  it('calls a collection what the admin calls it, once however often its data was asked for', () => {
    const problems: RenderProblem[] = [
      { ...MEDIA, type: 'data "team"' },
      { ...MEDIA, type: 'data "team"' },
    ]
    const options = { ...optionsOf({}), collectionLabel: (name: string) => `The ${name}` }
    expect(renderFailureView(t, entryOf(problems, false), options, nameOf)?.rows).toEqual([
      { key: 'data team', name: 'Data of the collection “The team”', cause: 'Data source not reachable.' },
    ])
  })

  it('says of data the site does not have that rendering again does not help, and whom it takes', () => {
    const missing = (code: string): RenderProblem => ({ kind: 'request', type: 'data "team"', code })
    const name = 'Data of the collection “Team”'
    const [route, collection, locale] = MISSING_DATA_CODES
    for (const code of [route, collection]) {
      expect(view([missing(code)])).toEqual({
        rows: [{ key: 'data team', name, cause: 'The website does not deliver this data.' }],
        fix: 'Look up the cause in the server log and repair it in the code of the website.',
      })
    }
    expect(view([missing(locale)])?.rows[0]?.cause).toBe('There is no data in the requested language.')
    expect(view([missing(route)], { log: false })?.fix).toBe('An administrator can repair this.')
    expect(view([missing(route)], { retried: true })?.fix).toBe(
      'Look up the cause in the server log and repair it in the code of the website.',
    )
    expect(offersRender(entryOf([missing(route)], false), true)).toBe(false)
    expect(offersRender(entryOf([{ ...missing(route), code: 'HTTP 503' }], false), true)).toBe(true)
    expect(renderFailedText(t, { ...entryOf([missing(route)], false), path: '/a', state: 'error' })).toBe(
      'Rendering the page failed: 1 part of the page with an error. The previous version stays online.',
    )
  })

  it('names no layout for the head or another part outside the blocks, and offers to render again', () => {
    const cause = 'A part of the page outside the blocks could not be rendered.'
    const fix = 'Render page again once the error is repaired.'
    expect(view([HEAD])).toEqual({
      rows: [{ key: 'page', name: 'Head of the page (<head>)', cause }],
      where: IN_LOG,
      fix,
    })
    expect(view([OUTSIDE])).toEqual({ rows: [{ key: 'page', cause }], where: IN_LOG, fix })
    for (const problem of [HEAD, OUTSIDE]) {
      expect(view([problem], { log: false })).toEqual({
        rows: [{ key: 'page', cause }],
        where: 'An administrator can repair this.',
        fix,
      })
      expect(view([problem], { log: false, retry: false, step: 'none' })).toEqual({
        rows: [{ key: 'page', cause }],
        where: 'An administrator can repair this.',
      })
      expect(offersRender(entryOf([problem], false), true)).toBe(true)
    }
    expect(view([threw('b', '1'), HEAD], { log: false })?.where).toBe('An administrator can look up the causes.')
  })

  it('names the text a block or the page shows without, why it is left out and what to change, and nothing to look up in the log', () => {
    const textName = (pointer: string, type?: string) => `${type ?? 'page'} ${pointer}`
    expect(view([TEXT], { textName })).toEqual({
      rows: [
        {
          key: 'block-0',
          id: 'b',
          name: '“Text” (position 2)',
          cause: 'prose /body: The text has more HTML elements inside each other than allowed.',
        },
      ],
      fix: 'Paste the text again without its formatting, then save.',
    })
    expect(view([PAGE_TEXT], { textName, step: 'publishCopy' })).toEqual({
      rows: [
        {
          key: 'text-0',
          name: 'page /intro',
          place: '/intro',
          cause: 'The text has more iframe elements and pieces of text in them than allowed.',
        },
      ],
      fix: 'Paste the text again, then save and publish the working copy.',
    })
    expect(view([TEXT], { step: 'none' })?.fix).toBe('Inform an administrator.')
    expect(view([TEXT])?.rows[0]?.cause).toMatch(/^Body: /)
  })

  it('names a text by its cause alone where the reason holds no place, and a limit without words as one', () => {
    expect(view([{ ...PAGE_TEXT, code: 'formatting-too-complex' }])).toMatchObject({
      rows: [{ cause: 'Formatting, such as bold or a link, goes around more paragraphs than allowed.' }],
      fix: 'Take out the formatting around the paragraphs and set it in each one, then save.',
    })
    const { field: _field, ...elsewhere } = PAGE_TEXT
    expect(view([elsewhere])?.rows).toEqual([
      {
        key: 'text-0',
        name: 'Page',
        cause: 'The text has more iframe elements and pieces of text in them than allowed.',
      },
    ])
    expect(view([{ ...elsewhere, code: 'text-too-odd' }])?.rows[0]?.cause).toBe(
      'A text is over a limit of the server and missing on the page.',
    )
  })

  it('counts the parts a reason does not name beside the rows, which keep the fix they share', () => {
    const failure = view(Array.from({ length: 12 }, () => threw('b', '1')))
    expect(failure?.rows).toHaveLength(10)
    expect(failure?.rows.every((row) => row.fix === undefined)).toBe(true)
    expect(failure).toMatchObject({
      more: 'More parts of the page could not be rendered.',
      where: 'The causes are in the server log.',
      fix: FIX.blockRender,
    })
  })

  it('reads the last failed attempt rather than the delivery before it', () => {
    const entry = {
      error: renderProblemsReason('/a', [threw('c', '2', 'columns')]),
      staleError: renderProblemsReason('/a', [threw('b', '1')]),
      stale: true,
      staleFailed: true,
    }
    expect(renderFailureView(t, entry, optionsOf({}), nameOf)?.rows.map((row) => row.id)).toEqual(['b'])
    expect(
      renderFailureView(
        t,
        { ...entry, staleError: 'delivery/static: could not read the document' },
        optionsOf({}),
        nameOf,
      ),
    ).toBeUndefined()
  })

  it('has nothing to say about any other failure', () => {
    const entry = { staleError: null, stale: false, staleFailed: false }
    expect(
      renderFailureView(t, { ...entry, error: 'renderer/nuxt: /a responded 404' }, optionsOf({}), nameOf),
    ).toBeUndefined()
    expect(renderFailureView(t, { ...entry, error: null }, optionsOf({}), nameOf)).toBeUndefined()
  })
})

describe('whether the editor offers to render the page again', () => {
  const failed = (problems: RenderProblem[]) => ({ ...entryOf(problems, true), staleFailed: true })

  it('does for an error a new attempt can pass, to a person who may', () => {
    expect(offersRender(failed([threw('b', '1'), unreached('d', '2.left.1'), MEDIA]), true)).toBe(true)
    expect(offersRender(failed([threw('b', '1')]), false)).toBe(false)
    expect(offersRender({ error: 'render timed out', staleError: null, stale: true, staleFailed: true }, true)).toBe(
      true,
    )
  })

  it('does not for a text over a limit, which only a change of the text repairs', () => {
    expect(offersRender(entryOf([TEXT], false), true)).toBe(false)
    expect(offersRender(entryOf([PAGE_TEXT, threw('b', '1')], false), true)).toBe(false)
  })

  it('does not for an unknown type or the layout, nor while the page is rendered again by itself', () => {
    expect(offersRender(failed([threw('b', '1'), UNKNOWN]), true)).toBe(false)
    expect(offersRender(failed([LAYOUT]), true)).toBe(false)
    expect(offersRender(entryOf([threw('b', '1')], true), true)).toBe(false)
  })
})

describe('whether a failed render fails each time until the page or the website changes', () => {
  it.each([
    ['a text over a limit in a block', [TEXT], true],
    ['one outside the blocks, beside an error', [threw('b', '1'), PAGE_TEXT], true],
    ['a block type without a component', [UNKNOWN], true],
    ['the layout', [LAYOUT], true],
    [
      'data the site does not have',
      [{ kind: 'request', type: 'collection "news"', code: MISSING_DATA_CODES[0] } satisfies RenderProblem],
      true,
    ],
    ['an error of a block', [threw('b', '1')], false],
    ['a data source that does not answer', [unreached('d', '2.left.1'), MEDIA], false],
    ['the head', [HEAD], false],
  ])('%s', (_case, problems, stays) => {
    expect(staysFailed(entryOf(problems, true))).toBe(stays)
  })

  it('does for a name too long for the storage, by the reason of the last attempt', () => {
    expect(staysFailed({ error: 'x', reason: 'storage-name-too-long', staleError: null })).toBe(true)
    expect(
      staysFailed({ error: 'x', reason: 'storage-name-too-long', staleError: 'busy', staleReason: 'storage-busy' }),
    ).toBe(false)
    expect(staysFailed({ error: 'render timed out', staleError: null })).toBe(false)
  })
})

describe('what the editor says at a block a render failed on', () => {
  const MARK = 'Block could not be rendered.'
  const BLOCK_FAILED = 'Block could not be rendered:'

  it('holds the cause, where it is found and the fix by the id of the block', () => {
    expect([
      ...failedBlockTexts(t, entryOf([threw('b', '1'), unreached('d', '2.left.1')], true), optionsOf({})),
    ]).toEqual([
      ['b', { mark: MARK, message: `${BLOCK_FAILED} Error in the block.`, where: IN_LOG, fix: FIX.block }],
      ['d', { mark: MARK, message: `${BLOCK_FAILED} Data source not reachable.` }],
    ])
  })

  it('offers to render again at every block a new attempt can pass, as the status does', () => {
    const texts = failedBlockTexts(t, entryOf([threw('b', '1'), unreached('d', '2.left.1')], false), optionsOf({}))
    expect(texts.get('d')).toEqual({
      mark: MARK,
      message: `${BLOCK_FAILED} Data source not reachable.`,
      fix: FIX_SOURCE,
      render: true,
    })
    expect(texts.get('b')).toEqual({
      mark: MARK,
      message: `${BLOCK_FAILED} Error in the block.`,
      where: IN_LOG,
      fix: FIX.blockRender,
      render: true,
    })
    expect(
      [...failedBlockTexts(t, entryOf([threw('b', '1'), UNKNOWN], false), optionsOf({})).values()].some(
        (text) => text.render,
      ),
    ).toBe(false)
    expect(
      failedBlockTexts(t, entryOf([unreached('d', '2.left.1')], false), optionsOf({ retry: false })).get('d'),
    ).toEqual({ mark: MARK, message: `${BLOCK_FAILED} Data source not reachable.`, fix: FIX.hide })
  })

  it('names the text at its block, without a way to render again', () => {
    expect(failedBlockTexts(t, entryOf([TEXT], false), optionsOf({})).get('b')).toEqual({
      mark: 'A text could not be rendered.',
      message: '“Body” could not be rendered: The text has more HTML elements inside each other than allowed.',
      fix: 'Paste the text again without its formatting, then save.',
    })
  })

  it('counts the failures no block can be marked for', () => {
    expect(
      unmarkedFailures(
        entryOf(
          Array.from({ length: 25 }, () => threw('b', '1')),
          false,
        ),
      ),
    ).toBe(15)
    expect(unmarkedFailures(entryOf([threw('b', '1')], false))).toBe(0)
    expect(unmarkedFailures(null)).toBe(0)
  })

  it('is empty for a page without a failure', () => {
    expect(failedBlockTexts(t, null, optionsOf({})).size).toBe(0)
    expect(
      failedBlockTexts(t, { error: null, staleError: null, stale: false, staleFailed: false }, optionsOf({})).size,
    ).toBe(0)
  })
})

describe('a page that failed while the form shows its working copy', () => {
  const rows: BlockRow[] = [
    { id: 'b', type: 'prose', props: { body: '<p>Written in the copy</p>' } },
    {
      id: 'c',
      type: 'columns',
      props: {},
      slots: { left: [{ id: 'd', type: 'prose', props: { body: '<p>Nested in the copy</p>' } }] },
    },
  ]
  const named = failedBlockName(t, 'en', rows, DEFS)
  const ofLive = (problems: RenderProblem[], step: FailureOptions['step']) =>
    renderFailureView(t, entryOf(problems, false), optionsOf({ step }), named)
  const nested: RenderProblem = { ...TEXT, id: 'd', position: '2.left.1', code: 'frames-too-complex' }

  it('names a block without the text the copy has there', () => {
    expect(ofLive([TEXT], 'save')?.rows[0]?.name).toBe('“Text – Written in the copy” (position 1)')
    expect(ofLive([TEXT, nested], 'applyCopy')?.rows.map(({ name, id }) => [name, id])).toEqual([
      ['“Text” (position 1)', 'b'],
      ['“Text” (position 1 in “Columns”, Left)', 'd'],
    ])
  })

  it('names the live version in the cause, and the copy in the fix, which may hold the repair already', () => {
    expect(
      ofLive([TEXT, nested, PAGE_TEXT, UNKNOWN, LAYOUT, threw('b', '1')], 'applyCopy')?.rows.map(({ cause, fix }) => [
        cause,
        fix,
      ]),
    ).toEqual([
      [
        'Body: The text of the live version has more HTML elements inside each other than allowed.',
        'Paste the text again without its formatting in the working copy, if not done yet, then publish the working copy.',
      ],
      [
        'Body: The text of the live version has more iframe elements and pieces of text in them than allowed.',
        'Paste the text again in the working copy, if not done yet, then publish the working copy.',
      ],
      [
        'Unknown block type in the live version.',
        'Hide the block in the working copy (the page then shows without it), if not done yet, then publish the working copy.',
      ],
      [
        'Error in the block of the live version.',
        'Hide the block in the working copy (the page then shows without it) or correct its content, if not done yet, then publish the working copy.',
      ],
      [
        'The text of the live version has more iframe elements and pieces of text in them than allowed.',
        'Paste the text again in the working copy, if not done yet, then publish the working copy.',
      ],
      [
        'The layout of the live version could not be rendered.',
        'Choose another layout in the working copy, if not done yet, then publish the working copy.',
      ],
    ])
    expect(ofLive([{ ...TEXT, code: 'formatting-too-complex' }], 'applyCopy')).toMatchObject({
      rows: [
        {
          cause:
            'Body: In the live version, formatting such as bold or a link goes around more paragraphs than allowed.',
        },
      ],
      fix: 'Take out the formatting around the paragraphs in the working copy and set it in each one, if not done yet, then publish the working copy.',
    })
    expect(ofLive([{ ...TEXT, code: 'text-too-odd' }], 'handOverCopy')).toMatchObject({
      rows: [{ cause: 'Body: A text of the live version is over a limit of the server and missing on the page.' }],
      fix: 'Paste the text again without its formatting in the working copy, if not done yet, then have another person publish the working copy.',
    })
    expect(ofLive([TEXT], 'askCopy')).toMatchObject({
      rows: [{ name: '“Text” (position 1)' }],
      fix: 'Inform an administrator.',
    })
  })

  it('says the same at the block', () => {
    expect(failedBlockTexts(t, entryOf([TEXT], false), optionsOf({ step: 'applyCopy' })).get('b')).toEqual({
      mark: 'A text could not be rendered.',
      message:
        '“Body” could not be rendered: The text of the live version has more HTML elements inside each other than allowed.',
      fix: 'Paste the text again without its formatting in the working copy, if not done yet, then publish the working copy.',
    })
  })
})

describe('the step that puts a repaired page online', () => {
  const copy = { blocked: null, mayApply: true, pending: false } as const

  it('is saving, or publishing the working copy a save goes into', () => {
    expect(repairStep({ canWrite: true, savesCopy: false, copy: undefined })).toBe('save')
    expect(repairStep({ canWrite: true, savesCopy: true, copy })).toBe('publishCopy')
  })

  it('is left to another person where the own one may not publish the copy', () => {
    expect(repairStep({ canWrite: true, savesCopy: true, copy: { ...copy, mayApply: false } })).toBe('handOver')
    expect(repairStep({ canWrite: true, savesCopy: true, copy: { ...copy, blocked: 'sameActor' } })).toBe('handOver')
    expect(repairStep({ canWrite: false, savesCopy: false, copy: undefined })).toBe('none')
  })

  it('is publishing alone once a copy is stored, since the live version is the one that failed', () => {
    const stored = { ...copy, pending: true }
    expect(repairStep({ canWrite: true, savesCopy: true, copy: stored })).toBe('applyCopy')
    expect(repairStep({ canWrite: true, savesCopy: true, copy: { ...stored, blocked: 'sameActor' } })).toBe(
      'handOverCopy',
    )
    expect(repairStep({ canWrite: false, savesCopy: false, copy: stored })).toBe('askCopy')
    expect(repairStep({ canWrite: true, savesCopy: false, copy: stored })).toBe('save')
  })
})

describe('the message after a failed render', () => {
  const said = (problems: RenderProblem[], publishedAt: number | null = 1) =>
    renderFailedText(t, { ...entryOf(problems, true), state: 'error', path: publishedAt === null ? null : '/a' })

  it('names the cause and what visitors see', () => {
    expect(said(Array.from({ length: 6 }, () => threw('b', '1')))).toBe(
      'Rendering the page failed: 6 blocks with errors. The previous version stays online.',
    )
    expect(said([threw('b', '1')], null)).toBe(
      'Rendering the page failed: 1 block with an error. The page is not online.',
    )
    expect(said([unreached('b', '1'), MEDIA])).toBe(
      'Rendering the page failed: data source not reachable. The previous version stays online.',
    )
    expect(said([LAYOUT])).toBe('Rendering the page failed: error in the layout. The previous version stays online.')
    expect(said([HEAD])).toBe(
      'Rendering the page failed: 1 part of the page with an error. The previous version stays online.',
    )
    expect(said([unreached('b', '1'), HEAD])).toBe(
      'Rendering the page failed: 2 parts of the page with errors. The previous version stays online.',
    )
    expect(said([threw('b', '1'), MEDIA])).toBe(
      'Rendering the page failed: 2 parts of the page with errors. The previous version stays online.',
    )
    expect(said(Array.from({ length: 25 }, () => threw('b', '1')))).toBe(
      'Rendering the page failed: 25 parts of the page with errors. The previous version stays online.',
    )
  })

  it('counts a text outside the blocks as a part of the page', () => {
    const failed = { ...entryOf([PAGE_TEXT], false), state: 'error', path: '/a', keepsPrevious: true } as const
    expect(renderFailedText(t, failed)).toContain('1 part of the page with an error')
  })

  it('names the effect alone where the reason says nothing an editor can use', () => {
    expect(
      renderFailedText(t, {
        error: 'render timed out',
        staleError: null,
        stale: true,
        staleFailed: true,
        state: 'error',
        path: '/a',
      }),
    ).toBe('Rendering the page failed. The previous version stays online.')
  })
})
