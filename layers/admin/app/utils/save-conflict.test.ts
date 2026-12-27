import { describe, expect, it } from 'vitest'
import { fieldContentEqual } from './field-content'
import {
  isStaleConflict,
  ownVersionOver,
  planRebase,
  sameFieldValue,
  withExpectedUpdatedAt,
  type RebaseInput,
} from './save-conflict'

const FIELDS = ['title', 'teaser', 'status', 'body', 'blockAliases']

function input(over: Partial<RebaseInput>): RebaseInput {
  const baseline = {
    title: 'Old',
    teaser: 'Short',
    status: 'draft',
    body: [{ id: 'b1', type: 'text' }],
    blockAliases: { de: { b1: 'intro' } },
  }
  return {
    fieldKeys: FIELDS,
    baseline,
    values: { ...baseline },
    stored: { ...baseline },
    blocksField: 'body',
    blockFields: {},
    locale: 'de',
    ...over,
  }
}

describe('planRebase', () => {
  it('merges without keeping anything when the form holds no edits', () => {
    expect(
      planRebase(input({ stored: { title: 'Theirs', teaser: 'Short', status: 'draft', body: [], blockAliases: {} } })),
    ).toEqual({ kind: 'merge', keep: {} })
  })

  it("keeps the own edit of a field the other side left alone, and takes the other side's edit of another field", () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Mine',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' } },
        },
        stored: {
          title: 'Old',
          teaser: 'Theirs',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' } },
        },
      }),
    )
    expect(plan).toEqual({ kind: 'merge', keep: { title: 'Mine' } })
  })

  it('merges a field both sides set to the same value', () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Same',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' } },
        },
        stored: {
          title: 'Same',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' } },
        },
      }),
    )
    expect(plan).toEqual({ kind: 'merge', keep: { title: 'Same' } })
  })

  it("asks nothing and calls it the form's own write when the stored values are the ones it sent", () => {
    const sent = {
      title: 'Sent',
      teaser: 'Short',
      status: 'draft',
      body: [{ id: 'b1', type: 'text' }],
      blockAliases: { de: { b1: 'intro' } },
    }
    const plan = planRebase(input({ sent, values: { ...sent, title: 'Typed since' }, stored: { ...sent } }))
    expect(plan).toEqual({ kind: 'merge', keep: { title: 'Typed since' }, own: true })
  })

  it('recognises its own write by what the fields hold, though the server stored an emptied text as null', () => {
    const body = (heading: string | null) => [{ id: 'b1', type: 'text', props: { heading } }]
    const equal = fieldContentEqual(() => ({
      fields: {},
      blocksField: 'body',
      blockFields: { text: { heading: { type: 'text', required: false, unique: false } } },
    }))
    const sent = { title: 'Old', teaser: 'Short', status: 'draft', body: body(''), blockAliases: {} }
    const stored = { ...sent, body: body(null) }
    expect(planRebase(input({ sent, values: { ...sent }, stored, equal }))).toEqual({
      kind: 'merge',
      keep: {},
      own: true,
    })
    expect(
      planRebase(input({ sent, values: { ...sent }, stored: { ...stored, teaser: 'Theirs' }, equal })),
    ).not.toHaveProperty('own')
  })

  it('leaves the status the form put back after its own unanswered publish as stored', () => {
    const sent = {
      title: 'Old',
      teaser: 'Short',
      status: 'published',
      body: [{ id: 'b1', type: 'text' }],
      blockAliases: { de: { b1: 'intro' } },
    }
    const plan = planRebase(
      input({
        sent,
        values: { ...sent, status: 'draft' },
        stored: { ...sent },
        status: { field: 'status', publishing: false },
      }),
    )
    expect(plan).toEqual({ kind: 'merge', keep: {}, own: true })
  })

  it("takes another writer's change on top of the sent values for what it is", () => {
    const sent = {
      title: 'Sent',
      teaser: 'Short',
      status: 'draft',
      body: [{ id: 'b1', type: 'text' }],
      blockAliases: { de: { b1: 'intro' } },
    }
    const plan = planRebase(input({ sent, values: sent, stored: { ...sent, teaser: 'Theirs' } }))
    expect(plan).not.toHaveProperty('own')
  })

  it('lists a field both sides changed to different values as an overlap and still keeps the other own edits', () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Mine',
          teaser: 'Mine too',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' } },
        },
        stored: {
          title: 'Theirs',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' } },
        },
      }),
    )
    expect(plan).toEqual({ kind: 'overlap', keep: { teaser: 'Mine too' }, fields: ['title'], blocks: false })
  })

  it('merges blocks changed on both sides block by block: the own added block stays and the block deleted elsewhere goes', () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [
            { id: 'b1', type: 'text' },
            { id: 'b2', type: 'text' },
          ],
          blockAliases: { de: { b1: 'intro' } },
        },
        stored: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [],
          blockAliases: { de: { b1: 'intro' }, en: { x1: 'top' } },
        },
      }),
    )
    expect(plan).toEqual({
      kind: 'merge',
      keep: { body: [{ id: 'b2', type: 'text' }], blockAliases: { de: {}, en: { x1: 'top' } } },
    })
  })

  it('marks blocks as an overlap without a block merge when both sides changed their order differently', () => {
    const three = (order: string[]) => order.map((id) => ({ id, type: 'text' }))
    const plan = planRebase(
      input({
        baseline: { title: 'Old', teaser: 'Short', status: 'draft', body: three(['b1', 'b2', 'b3']), blockAliases: {} },
        values: { title: 'Old', teaser: 'Short', status: 'draft', body: three(['b2', 'b1', 'b3']), blockAliases: {} },
        stored: { title: 'Old', teaser: 'Short', status: 'draft', body: three(['b3', 'b1', 'b2']), blockAliases: {} },
      }),
    )
    expect(plan).toEqual({ kind: 'overlap', keep: {}, fields: [], blocks: true })
  })

  it('hands the same block changed on both sides to a choice, with the other fields still merged', () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Mine',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text', props: { text: 'mine' } }],
          blockAliases: { de: { b1: 'intro' } },
        },
        stored: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text', props: { text: 'theirs' } }],
          blockAliases: { de: { b1: 'intro' } },
        },
      }),
    )
    if (plan.kind !== 'overlap' || !plan.blockChoices) throw new Error('expected a block choice')
    expect(plan).toMatchObject({ keep: { title: 'Mine' }, fields: [], blocks: false })
    expect(plan.blockChoices.conflicts.map((entry) => entry.id)).toEqual(['b1'])
  })

  it("compares block aliases only for the locale being edited and keeps the other locale's stored aliases", () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'start' } },
        },
        stored: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'intro' }, en: { x1: 'top' } },
        },
      }),
    )
    expect(plan).toEqual({ kind: 'merge', keep: { blockAliases: { de: { b1: 'start' }, en: { x1: 'top' } } } })
  })

  it('counts aliases of the same block in the same locale changed on both sides as a choice for that block', () => {
    const plan = planRebase(
      input({
        values: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'start' } },
        },
        stored: {
          title: 'Old',
          teaser: 'Short',
          status: 'draft',
          body: [{ id: 'b1', type: 'text' }],
          blockAliases: { de: { b1: 'top' } },
        },
      }),
    )
    expect(plan).toMatchObject({
      kind: 'overlap',
      fields: [],
      blocks: false,
      blockChoices: { conflicts: [{ id: 'b1', aliasDiffers: true }] },
    })
  })
  describe('with the blocks and their aliases as one unit', () => {
    const two = [
      { id: 'b1', type: 'text' },
      { id: 'b2', type: 'text' },
    ]
    const base = { title: 'Old', teaser: 'Short', status: 'draft', body: two, blockAliases: { de: { b1: 'intro' } } }

    it('keeps a block the form deleted when the other side only gave it an alias, and marks it', () => {
      const plan = planRebase(
        input({
          baseline: base,
          values: { ...base, body: [two[0]] },
          stored: { ...base, blockAliases: { de: { b1: 'intro', b2: 'contact' } } },
        }),
      )
      expect(plan).toMatchObject({
        kind: 'overlap',
        keep: {},
        fields: [],
        blocks: false,
        blockChoices: { conflicts: [], kept: [{ id: 'b2', editedBy: 'stored', alias: 'contact' }] },
      })
    })

    it('keeps the alias the form gave a block the other side deleted, and marks the block', () => {
      const plan = planRebase(
        input({
          baseline: base,
          values: { ...base, blockAliases: { de: { b1: 'intro', b2: 'contact' } } },
          stored: { ...base, body: [two[0]] },
        }),
      )
      expect(plan).toMatchObject({
        kind: 'overlap',
        keep: {},
        fields: [],
        blocks: false,
        blockChoices: { conflicts: [], kept: [{ id: 'b2', editedBy: 'mine', alias: 'contact' }] },
      })
    })

    it('merges the blocks the form changed with the aliases the other side gave another block, without a question', () => {
      const plan = planRebase(
        input({
          baseline: base,
          values: { ...base, body: [{ id: 'b1', type: 'text', props: { text: 'mine' } }, two[1]] },
          stored: { ...base, blockAliases: { de: { b1: 'intro', b2: 'contact' }, en: { b1: 'top' } } },
        }),
      )
      expect(plan).toEqual({
        kind: 'merge',
        keep: {
          body: [
            { id: 'b1', type: 'text', props: { text: 'mine' } },
            { id: 'b2', type: 'text' },
          ],
          blockAliases: { de: { b1: 'intro', b2: 'contact' }, en: { b1: 'top' } },
        },
      })
    })

    it('merges the aliases the form gave a block with the blocks the other side changed elsewhere, without a question', () => {
      const plan = planRebase(
        input({
          baseline: base,
          values: { ...base, blockAliases: { de: { b1: 'intro', b2: 'contact' } } },
          stored: {
            ...base,
            body: [{ id: 'b1', type: 'text', props: { text: 'theirs' } }, two[1]],
            blockAliases: { de: { b1: 'intro' }, en: { b1: 'top' } },
          },
        }),
      )
      expect(plan).toEqual({
        kind: 'merge',
        keep: {
          body: [
            { id: 'b1', type: 'text', props: { text: 'theirs' } },
            { id: 'b2', type: 'text' },
          ],
          blockAliases: { de: { b1: 'intro', b2: 'contact' }, en: { b1: 'top' } },
        },
      })
    })

    it('still takes the blocks and aliases field by field when only one side touched them', () => {
      const own = planRebase(
        input({
          baseline: base,
          values: { ...base, body: [two[0]], blockAliases: { de: { b1: 'start' } } },
          stored: { ...base, title: 'Theirs' },
        }),
      )
      expect(own).toEqual({ kind: 'merge', keep: { body: [two[0]], blockAliases: { de: { b1: 'start' } } } })
      const theirs = planRebase(
        input({
          baseline: base,
          values: { ...base, title: 'Mine' },
          stored: { ...base, body: [two[0]], blockAliases: { de: { b1: 'start' } } },
        }),
      )
      expect(theirs).toEqual({ kind: 'merge', keep: { title: 'Mine' } })
    })
  })
})

describe('planRebase with the workflow status', () => {
  const status = (publishing: boolean) => ({ status: { field: 'status', publishing } })
  const base = {
    title: 'Old',
    teaser: 'Short',
    status: 'draft',
    body: [{ id: 'b1', type: 'text' }],
    blockAliases: { de: { b1: 'intro' } },
  }

  it('asks for the status when it was published meanwhile and the form still holds the draft, keeping the own edits', () => {
    const plan = planRebase(
      input({ ...status(false), values: { ...base, title: 'Mine' }, stored: { ...base, status: 'published' } }),
    )
    expect(plan).toEqual({
      kind: 'overlap',
      keep: { title: 'Mine' },
      fields: ['status'],
      blocks: false,
      status: { field: 'status', reason: 'changed', loaded: 'draft', unseen: [] },
    })
  })

  it('asks for the status when it was taken back meanwhile and the form still holds the live one', () => {
    const live = { ...base, status: 'published' }
    const plan = planRebase(
      input({ ...status(false), baseline: live, values: { ...live, teaser: 'Mine' }, stored: base }),
    )
    expect(plan).toEqual({
      kind: 'overlap',
      keep: { teaser: 'Mine' },
      fields: ['status'],
      blocks: false,
      status: { field: 'status', reason: 'changed', loaded: 'published', unseen: [] },
    })
  })

  it('merges a status set meanwhile to the value the form holds too', () => {
    const plan = planRebase(
      input({ ...status(true), values: { ...base, status: 'published' }, stored: { ...base, status: 'published' } }),
    )
    expect(plan).toEqual({ kind: 'merge', keep: { status: 'published' } })
  })

  it('asks for the status when a publish meets other fields of the locale changed meanwhile, and names them', () => {
    const plan = planRebase(
      input({ ...status(true), values: { ...base, status: 'published' }, stored: { ...base, teaser: 'Theirs' } }),
    )
    expect(plan).toEqual({
      kind: 'overlap',
      keep: {},
      fields: ['status'],
      blocks: false,
      status: { field: 'status', reason: 'publishing', loaded: 'draft', unseen: ['teaser'] },
    })
  })

  it('names blocks or their aliases changed meanwhile once, as the blocks, among what a publish puts live', () => {
    const plan = planRebase(
      input({
        ...status(true),
        values: { ...base, status: 'published' },
        stored: { ...base, title: 'Theirs', blockAliases: { de: { b1: 'opening' } } },
      }),
    )
    expect(plan.kind === 'overlap' && plan.status?.unseen).toEqual(['title', 'body'])
  })

  it('leaves a field both sides changed out of what a publish puts live unseen, since the dialog shows it already', () => {
    const plan = planRebase(
      input({
        ...status(true),
        values: { ...base, title: 'Mine', status: 'published' },
        stored: { ...base, title: 'Theirs', teaser: 'Theirs' },
      }),
    )
    expect(plan).toMatchObject({
      kind: 'overlap',
      fields: ['title', 'status'],
      status: { reason: 'publishing', unseen: ['teaser'] },
    })
  })

  it('carries a publish over when nothing of the locale changed meanwhile, and a plain save or a take-back over other changes', () => {
    expect(planRebase(input({ ...status(true), values: { ...base, status: 'published' } }))).toEqual({
      kind: 'merge',
      keep: { status: 'published' },
    })
    expect(
      planRebase(
        input({ ...status(false), values: { ...base, title: 'Mine' }, stored: { ...base, teaser: 'Theirs' } }),
      ),
    ).toEqual({ kind: 'merge', keep: { title: 'Mine' } })
    const live = { ...base, status: 'published' }
    expect(
      planRebase(input({ ...status(false), baseline: live, values: base, stored: { ...live, teaser: 'Theirs' } })),
    ).toEqual({ kind: 'merge', keep: { status: 'draft' } })
  })

  it('lists the status once when both sides changed it to different values', () => {
    const plan = planRebase(
      input({ ...status(true), values: { ...base, status: 'published' }, stored: { ...base, status: 'finished' } }),
    )
    expect(plan).toEqual({
      kind: 'overlap',
      keep: {},
      fields: ['status'],
      blocks: false,
      status: { field: 'status', reason: 'changed', loaded: 'draft', unseen: [] },
    })
  })
})

describe('sameFieldValue', () => {
  it('compares the block aliases of the edited locale only, and every other field as a whole', () => {
    const aliases = (de: string, en: string) => ({ de: { b1: de }, en: { b1: en } })
    expect(sameFieldValue('blockAliases', aliases('Intro', 'Intro'), aliases('Intro', 'Opening'), 'de')).toBe(true)
    expect(sameFieldValue('blockAliases', aliases('Intro', 'Intro'), aliases('Intro', 'Opening'), 'en')).toBe(false)
    expect(sameFieldValue('title', { de: 'a' }, { de: 'b' }, 'en')).toBe(false)
  })
})

describe('ownVersionOver', () => {
  it('puts the own blocks, the own aliases of the edited locale and the own overlapping fields over the stored record', () => {
    const stored = {
      row: { id: 'p', createdAt: 1, updatedAt: 9 },
      updatedAt: 9,
      values: { title: 'Theirs', body: ['theirs'], blockAliases: { de: { b1: 'Ihr' }, en: { b1: 'Theirs' } } },
    }
    const conflict = { kind: 'overlap' as const, stored, keep: { slug: 'mine' }, fields: ['title'], blocks: true }
    const values = {
      title: 'Mine',
      body: ['mine'],
      slug: 'mine',
      blockAliases: { de: { b1: 'Meins' }, en: { b1: 'Old' } },
    }

    expect(ownVersionOver(conflict, values, 'body', 'de')).toEqual({
      slug: 'mine',
      title: 'Mine',
      body: ['mine'],
      blockAliases: { de: { b1: 'Meins' }, en: { b1: 'Theirs' } },
    })
  })
})

describe('isStaleConflict', () => {
  it('recognizes only a conflict whose reason is stale', () => {
    expect(isStaleConflict({ code: 'CONFLICT', details: { reason: 'stale' } })).toBe(true)
    expect(isStaleConflict({ code: 'CONFLICT', details: { reason: 'exists' } })).toBe(false)
    expect(isStaleConflict({ code: 'CONFLICT' })).toBe(false)
    expect(isStaleConflict({ code: 'VALIDATION', details: { reason: 'stale' } })).toBe(false)
    expect(isStaleConflict(null)).toBe(false)
  })
})

describe('withExpectedUpdatedAt', () => {
  it('adds the token to the query, and leaves the query as it is without one', () => {
    expect(withExpectedUpdatedAt({ locale: 'de' }, 5)).toEqual({ locale: 'de', expectedUpdatedAt: 5 })
    expect(withExpectedUpdatedAt(undefined, 0)).toEqual({ expectedUpdatedAt: 0 })
    expect(withExpectedUpdatedAt({ locale: 'de' }, null)).toEqual({ locale: 'de' })
    expect(withExpectedUpdatedAt(undefined, null)).toBeUndefined()
  })
})

describe('planRebase and the default of a block prop', () => {
  const blockFields = { notice: { heading: { default: 'News' }, note: {} } }
  const notice = (id: string, props: Record<string, unknown>) => ({ id, type: 'notice', props })
  const withBody = (body: unknown[]) => ({ title: 'Old', teaser: 'Short', status: 'draft', body, blockAliases: {} })
  const base = [notice('a', { note: 'x' }), notice('b', { note: 'x' })]
  const mine = [notice('a', { note: 'x', heading: '' }), notice('b', { note: 'x' })]

  it('keeps the emptied prop when the other side changed another block', () => {
    const stored = [notice('a', { note: 'x' }), notice('b', { note: 'theirs' })]
    expect(
      planRebase(input({ baseline: withBody(base), values: withBody(mine), stored: withBody(stored), blockFields })),
    ).toMatchObject({
      kind: 'merge',
      keep: { body: [notice('a', { note: 'x', heading: '' }), notice('b', { note: 'theirs' })] },
    })
  })

  it('asks when the other side changed the same prop', () => {
    const stored = [notice('a', { note: 'x', heading: 'Theirs' }), notice('b', { note: 'x' })]
    expect(
      planRebase(input({ baseline: withBody(base), values: withBody(mine), stored: withBody(stored), blockFields })),
    ).toMatchObject({ kind: 'overlap', blocks: false, blockChoices: { conflicts: [{ id: 'a', props: ['heading'] }] } })
  })
})
