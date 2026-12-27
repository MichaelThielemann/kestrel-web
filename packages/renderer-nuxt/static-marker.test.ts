import { describe, expect, it } from 'vitest'
import {
  countedProblemsReason,
  MISSING_DATA_CODES,
  renderFailureOf,
  renderProblemsReason,
  type RenderProblem,
} from './static-marker.ts'

const block = (position: string, code = 'TypeError'): RenderProblem => ({
  kind: 'error',
  type: 'hero',
  id: `b${position}`,
  position,
  code,
})

describe('a render failure read back from its stored reason', () => {
  it('names each block with its kind, type, id and position, and what was asked for in vain', () => {
    const reason = renderProblemsReason('/a', [
      block('3'),
      { ...block('4', 'ECONNREFUSED'), cause: 'source' },
      { kind: 'unknown', type: 'odd "type"', position: '1.left.2' },
      { kind: 'request', type: 'media "m1"', code: 'HTTP 500' },
      { kind: 'request', type: 'media "m2"', code: 'HTTP 500' },
      { kind: 'request', type: 'site settings "de"', code: 'HTTP 500' },
    ])
    expect(renderFailureOf(reason)).toEqual({
      blocks: [
        { kind: 'error', type: 'hero', id: 'b3', position: '3' },
        { kind: 'source', type: 'hero', id: 'b4', position: '4' },
        { kind: 'unknown', type: 'odd "type"', position: '1.left.2' },
      ],
      requests: [
        { subject: 'media', name: 'm1', code: 'HTTP 500' },
        { subject: 'media', name: 'm2', code: 'HTTP 500' },
        { subject: 'site settings', name: 'de', code: 'HTTP 500' },
      ],
      others: 0,
    })
  })

  it('names the data a page asked for and why the site has none', () => {
    const requestsOf = (...codes: (string | undefined)[]) =>
      renderFailureOf(
        renderProblemsReason(
          '/a',
          codes.map((code): RenderProblem => ({
            kind: 'request',
            type: 'data "team"',
            ...(code === undefined ? {} : { code }),
          })),
        ),
      )?.requests
    for (const code of [...MISSING_DATA_CODES, 'HTTP 503', 'ECONNREFUSED'])
      expect(requestsOf(code)).toEqual([{ subject: 'data', name: 'team', code }])
    expect(requestsOf(undefined, 'HTTP 503', undefined)).toEqual([
      { subject: 'data', name: 'team' },
      { subject: 'data', name: 'team', code: 'HTTP 503' },
      { subject: 'data', name: 'team' },
    ])
  })

  it('tells an error of the layout, of the head and of another part outside the blocks from a source it could not read', () => {
    const outside = (problem: Partial<RenderProblem>) =>
      renderFailureOf(renderProblemsReason('/a', [{ kind: 'page', type: '', ...problem }]))
    expect(outside({ part: 'layout' })).toEqual({ blocks: [], outside: 'layout', requests: [], others: 0 })
    expect(outside({ part: 'head', code: 'TypeError' })).toEqual({
      blocks: [],
      outside: 'head',
      requests: [],
      others: 0,
    })
    expect(outside({})).toEqual({ blocks: [], outside: 'page', requests: [], others: 0 })
    for (const part of ['layout', 'head', undefined] as const) {
      expect(outside({ ...(part === undefined ? {} : { part }), cause: 'source' })).toEqual({
        blocks: [],
        outside: 'source',
        requests: [],
        others: 0,
      })
    }
  })

  it('holds what failed and its code, and points to the server log for the message', () => {
    const reason = renderProblemsReason('/a', [
      block('1'),
      { ...block('2', 'ECONNREFUSED'), cause: 'source' },
      { kind: 'request', type: 'media "m1"', code: 'HTTP 503' },
      { kind: 'page', type: '' },
    ])
    expect(reason.split('\n')).toEqual([
      '/a: Block "hero" (position 1, id b1) failed to render: TypeError',
      'Block "hero" (position 2, id b2) could not read its data source: ECONNREFUSED',
      'Request for media "m1" failed: HTTP 503',
      'Page failed to render outside its blocks; the server log has the message',
    ])
    expect(renderProblemsReason('/a', [{ kind: 'unknown', type: 'old' }])).toBe(
      '/a: Block "old" has no component in app/blocks/',
    )
  })

  it('names a text that is not read with its block, its field and the reason, and does not point to the log for more', () => {
    const text = (problem: Partial<RenderProblem>): RenderProblem => ({
      kind: 'text',
      type: 'prose',
      id: 'b1',
      position: '2',
      code: 'markup-too-deep',
      ...problem,
    })
    const problems = [
      text({ field: '/body' }),
      text({ field: '/a "quoted"\nname/0', code: 'frames-too-complex' }),
      text({ id: undefined, position: undefined, code: 'HTTP 503' }),
      { kind: 'text', type: '', field: '/intro', code: 'markup-too-deep' },
      { kind: 'text', type: '' },
    ] satisfies RenderProblem[]
    const reason = renderProblemsReason('/a', problems)
    expect(reason.split('\n')).toEqual([
      '/a: Block "prose" (position 2, id b1) has a text at "/body" that is not read: markup-too-deep',
      'Block "prose" (position 2, id b1) has a text at "/a \\"quoted\\"\\nname/0" that is not read: frames-too-complex',
      'Block "prose" has a text that is not read',
      'Page has a text at "/intro" outside its blocks that is not read: markup-too-deep',
      'Page has a text outside its blocks that is not read',
    ])
    expect(renderFailureOf(reason)).toEqual({
      blocks: [
        { kind: 'text', type: 'prose', id: 'b1', position: '2', field: '/body', code: 'markup-too-deep' },
        {
          kind: 'text',
          type: 'prose',
          id: 'b1',
          position: '2',
          field: '/a "quoted"\nname/0',
          code: 'frames-too-complex',
        },
        { kind: 'text', type: 'prose' },
      ],
      texts: [{ field: '/intro', code: 'markup-too-deep' }, {}],
      requests: [],
      others: 0,
    })
    expect(
      renderFailureOf(renderProblemsReason('/a', [text({}), block('3')]))?.blocks.map(({ kind, code }) => [kind, code]),
    ).toEqual([
      ['text', 'markup-too-deep'],
      ['error', undefined],
    ])
  })

  it('names the layout and the head as the part that failed', () => {
    expect(
      renderProblemsReason('/a', [
        { kind: 'page', part: 'layout', type: '', code: 'TypeError' },
        { kind: 'page', part: 'head', type: '', code: 'HTTP 503', cause: 'source' },
      ]).split('\n'),
    ).toEqual([
      '/a: Page layout failed to render: TypeError',
      'Page head could not read a data source: HTTP 503; the server log has the message',
    ])
  })

  it('leaves out a code that has not the form of one', () => {
    for (const code of [
      'connect ECONNREFUSED 10.0.0.7:8443',
      'http://10.0.0.7',
      'HTTP 503 feed-4',
      'a\nb',
      'x'.repeat(65),
      '',
    ]) {
      expect(renderProblemsReason('/a', [block('1', code)])).toBe(
        '/a: Block "hero" (position 1, id b1) failed to render; the server log has the message',
      )
    }
  })

  it('names ten problems and counts the rest', () => {
    const reason = renderProblemsReason(
      '/a',
      Array.from({ length: 13 }, (_, index) => block(String(index + 1))),
    )
    expect(reason.split('\n')).toHaveLength(11)
    expect(renderFailureOf(reason)).toMatchObject({ others: 3 })
    expect(renderFailureOf(reason)?.blocks).toHaveLength(10)
  })

  it('reads the count from a reason without names, in both wordings', () => {
    expect(renderFailureOf(countedProblemsReason('/a', '2'))).toEqual({ blocks: [], requests: [], others: 2 })
    expect(
      renderFailureOf(
        'renderer/nuxt: /a rendered without 3 block(s) that threw or have no component in app/blocks/; the server log names them',
      ),
    ).toEqual({ blocks: [], requests: [], others: 3 })
  })

  it('finds nothing in any other reason', () => {
    for (const reason of ['renderer/nuxt: /a responded 404', '', null, undefined])
      expect(renderFailureOf(reason)).toBeUndefined()
  })
})
