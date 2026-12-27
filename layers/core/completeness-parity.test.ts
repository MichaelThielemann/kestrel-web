import { beforeAll, describe, expect, it } from 'vitest'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { documentGaps } from '@michaelthielemann/kestrel-contracts/helpers/completeness'
import { blockSchema } from './block-schema'
import { completenessBlocks, completenessCases } from './__fixtures__/completeness-cases'
import { random } from './__fixtures__/random'
import { formGaps } from './app/utils/form-gaps'

let validator: Validator

beforeAll(async () => {
  validator = await createValidator(
    { schemas: { 'pages.body': blockSchema(completenessBlocks) }, maxDepth: 32, maxNodes: 20_000 },
    process.cwd(),
    silentLogger,
  )
})

const server = (body: unknown[]) => [...validator.gaps('pages.body', body, 1000).paths].sort()
const editor = (body: unknown[]) =>
  formGaps(
    { fields: { body: { type: 'blocks', required: false, unique: false } }, blocks: completenessBlocks },
    { body },
    1000,
  )
    .paths.map((path) => path.slice('/body'.length))
    .sort()

function tree(next: (n: number) => number, depth: number): unknown[] {
  const pick = <T>(...values: T[]): T => values[next(values.length)]!
  const maybe = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(() => next(5) !== 0))
  const links = () => Array.from({ length: next(3) }, () => maybe({ url: pick('', 'u', null) }))
  const range = () => pick(null, { from: 1, to: 2 }, { from: null, to: 2 }, { from: 1, to: null })
  return Array.from({ length: next(4) }, () => {
    const type = pick('teaser', 'lead', 'list', 'span', 'gate', 'plan', 'gone', ...(depth < 3 ? ['columns'] : []))
    const props =
      type === 'teaser'
        ? { title: pick('', 'x', null), tags: pick([], ['a']) }
        : type === 'lead'
          ? { title: pick('', 'x', null), more: pick(true, false), label: pick('', 'x') }
          : type === 'list'
            ? { items: Array.from({ length: next(3) }, () => maybe({ name: pick('', 'n'), links: links() })) }
            : type === 'span'
              ? { when: range(), maybe: range() }
              : type === 'gate'
                ? { count: pick(0, 1, 2, 3, 4, null), many: pick('', 'x'), other: pick('', 'x'), both: pick('', 'x') }
                : type === 'plan'
                  ? { days: Array.from({ length: next(3) }, () => maybe({ when: range() })) }
                  : {}
    return {
      type,
      ...(next(8) === 0 ? {} : { props: maybe(props) }),
      ...(next(5) === 0 ? { hidden: true } : {}),
      ...(type === 'columns' ? { slots: { left: tree(next, depth + 1), right: tree(next, depth + 1) } } : {}),
    }
  })
}

describe('the editor and the server find the same empty places', () => {
  it.each(completenessCases)('$name', ({ body, expected }) => {
    expect(server(body)).toEqual(expected)
    expect(editor(body)).toEqual(expected)
  })

  it('in random trees', () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const body = tree(random(seed), 0)
      expect(editor(body), `seed ${seed}: ${JSON.stringify(body)}`).toEqual(server(body))
    }
  })
})

describe('the editor and the server find the same empty places of a page', () => {
  const model = {
    title: { type: 'text' as const, required: true },
    reason: { type: 'text' as const, required: true },
    body: { type: 'json' as const },
  }
  const editorFields = {
    title: { type: 'text', required: true, unique: false },
    reason: { type: 'text', required: true, unique: false, condition: { field: 'title', is: 'none' } },
    body: { type: 'blocks', required: false, unique: false },
  }

  it.each([
    { name: 'empty fields, one of them hidden by its condition', document: { title: 'Fair', reason: '', body: [] } },
    { name: 'nothing filled', document: { title: null, body: [{ type: 'teaser', props: {} }] } },
    {
      name: 'everything filled',
      document: { title: 'Fair', reason: 'x', body: [{ type: 'teaser', props: { title: 'x', tags: ['a'] } }] },
    },
  ])('$name', ({ document }) => {
    const answered = documentGaps({ type: 'pages', fields: model, completeness: validator }, document).paths
    const found = formGaps({ fields: editorFields, blocks: completenessBlocks, blocksField: 'body' }, document).paths

    expect([...found].sort()).toEqual([...answered].sort())
  })
})
