import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { createPersistenceSqlite } from '@michaelthielemann/kestrel-persistence-sqlite/impl'
import { createContentDefault } from '@michaelthielemann/kestrel-content-default/impl'
import { createReferencesDefault } from '@michaelthielemann/kestrel-references-default/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { describe, expect, it } from 'vitest'
import type { FieldTypes } from './field-types'
import { assertReadMarks } from './unread-marks'

const conditional = (mark: Record<string, unknown>) => ({
  type: 'object',
  if: { required: ['a'] },
  then: { properties: { a: { type: 'string', ...mark } } },
})
const card = (mark: Record<string, unknown>): FieldTypes => ({ card: { storage: 'json', schema: conditional(mark) } })

function reason(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  return ''
}

const marks: [name: string, mark: Record<string, unknown>][] = [
  ['format: "html"', { format: 'html' }],
  ['x-kestrel-address', { 'x-kestrel-address': 'url' }],
  ['x-kestrel-filled', { not: { 'x-kestrel-filled': true } }],
  ['x-kestrel-ref', { 'x-kestrel-ref': 'media' }],
]

describe('a mark of a field type that the server does not read', () => {
  it.each(marks)('stops the build with the file, the type, the place, the cause and the fix: %s', (name, mark) => {
    const message = reason(() => assertReadMarks(card(mark)))
    expect(message).toContain('shared/field-types.ts, field type "card": ')
    expect(message).toContain(name)
    expect(message).toMatch(/at #\/then\S* is not read, because .+, so .+; state the mark /)
  })

  it('is named with the statement the server refuses to start with', async () => {
    const html = card({ format: 'html' }).card!.schema
    const start = await createValidator(
      { schemas: { 'a.b': html }, maxDepth: 64, maxNodes: 100000 },
      process.cwd(),
      silentLogger,
    ).then(
      () => '',
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    )
    expect(start).not.toBe('')
    const db = createPersistenceSqlite({ file: ':memory:' }, { logger: silentLogger })
    const content = await createContentDefault({ types: { entries: { kind: 'multi', fields: { card: 'json' } } } }, db)
    const ref = card({ 'x-kestrel-ref': 'media' }).card!.schema
    const index = reason(() =>
      createReferencesDefault(
        { targets: { media: { media: true } }, schemas: { 'entries.card': { schema: ref } } },
        content,
        db,
        Date.now,
      ),
    )
    db.close()
    for (const [mark, server] of [
      [{ format: 'html' }, start],
      [{ 'x-kestrel-ref': 'media' }, index],
    ] as const) {
      const statement = reason(() => assertReadMarks(card(mark))).split('field type "card": ')[1]!
      expect(server).toContain(statement)
    }
  })

  it('leaves a field type alone whose marks are all read', () => {
    const read: FieldTypes = {
      card: {
        storage: 'json',
        schema: {
          type: 'object',
          properties: { a: { type: 'string', format: 'html' } },
          patternProperties: { '^b': { 'x-kestrel-ref': 'media' } },
        },
      },
    }
    expect(reason(() => assertReadMarks(read))).toBe('')
  })
})
