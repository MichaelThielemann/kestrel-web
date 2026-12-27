import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { describe, expect, it, onTestFinished } from 'vitest'
import type { RevisionDetail, RevisionSummary } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { interpolate } from '#kestrel-admin/composables/useT'
import { boundaryCast } from '#kestrel/cast'
import PageHistoryDetails from './PageHistoryDetails.vue'
import UiDisabledHint from './ui/DisabledHint.vue'

const summary: RevisionSummary = {
  id: 'r1',
  collection: 'pages',
  documentId: 'd1',
  locale: 'en',
  parentId: null,
  createdAt: 0,
  author: { id: 'u1', name: 'A' },
  kind: 'save',
  label: null,
  status: 'draft',
  live: false,
  bytes: 10,
  skipped: false,
}

const baseProps = {
  summary,
  detail: null,
  loading: false,
  busy: false,
  isHead: false,
  branch: 1,
  canLabel: true,
  statusChoices: [],
  dirty: false,
  values: {},
  fieldKeys: [],
  fieldLabels: {},
  blocksField: '',
  droppedFields: [],
  missingFields: [],
}

describe('PageHistoryDetails', () => {
  it('shows the status by its label in the language of the admin, not as the stored value', async () => {
    const wrapper = await mountSuspended(PageHistoryDetails, {
      props: {
        ...baseProps,
        canRestore: false,
        statusChoices: [{ value: 'draft', label: { en: 'Draft', de: 'Entwurf' } }],
      },
    })
    expect(wrapper.text()).toContain('Draft')
    expect(wrapper.text()).not.toContain('draft')
  })

  it('leaves out the size and the status an account with a field grant does not get, and says that fields are missing', async () => {
    const { bytes: _, ...sizeless } = summary
    const terms = (wrapper: VueWrapper) => wrapper.findAll('dt').map((term) => term.text())
    const wrapper = await mountSuspended(PageHistoryDetails, {
      props: { ...baseProps, summary: { ...sizeless, status: null }, canRestore: false, partial: true },
    })
    expect(terms(wrapper)).not.toContain(en['revisions.size'])
    expect(terms(wrapper)).not.toContain(en['revisions.status'])
    expect(wrapper.text()).toContain(en['revisions.partial'])
    const whole = await mountSuspended(PageHistoryDetails, { props: { ...baseProps, canRestore: false } })
    expect(terms(whole)).toEqual(expect.arrayContaining([en['revisions.size'], en['revisions.status']]))
    expect(whole.text()).not.toContain(en['revisions.partial'])
  })

  it('states the status once, as a status pill', async () => {
    const statusChoices = [{ value: 'published', label: { en: 'Published', de: 'Veröffentlicht' } }]
    const live = await mountSuspended(PageHistoryDetails, {
      props: {
        ...baseProps,
        summary: { ...summary, status: 'published', live: true },
        canRestore: false,
        statusChoices,
      },
    })
    const pills = live.findAll('dd .ui-badge')
    expect(pills.map((pill) => [pill.text(), pill.attributes('data-variant')])).toEqual([['Published', 'success']])
    expect(live.findAll('dd').filter((value) => value.text().includes('Published'))).toHaveLength(1)
    const draft = await mountSuspended(PageHistoryDetails, { props: { ...baseProps, canRestore: false } })
    expect(draft.get('dd .ui-badge').attributes('data-variant')).toBe('muted')
    const unknown = await mountSuspended(PageHistoryDetails, {
      props: { ...baseProps, summary: { ...summary, status: null }, canRestore: false },
    })
    expect(unknown.find('dd .ui-badge').exists()).toBe(false)
  })

  it('offers a restore action with the restoreRevision capability', async () => {
    const wrapper = await mountSuspended(PageHistoryDetails, { props: { ...baseProps, canRestore: true } })

    expect(wrapper.text()).toContain(en['revisions.restoreAction'])
    expect(wrapper.get('.history-details__actions .ui-button__icon').attributes('data-icon')).toBe('rotate-ccw')
  })

  it('sends the name of a version as it was typed, and an emptied one as removed', async () => {
    const wrapper = await mountSuspended(PageHistoryDetails, {
      props: { ...baseProps, summary: { ...summary, label: 'Before' }, canRestore: false },
    })
    const field = wrapper.get<HTMLInputElement>('.history-details__label input')
    const save = wrapper.get<HTMLButtonElement>(`[aria-label="${en['revisions.labelSaveLabel']}"]`)
    expect(save.element.disabled).toBe(true)

    await field.setValue('Before ')
    await save.trigger('click')
    await field.setValue('')
    await save.trigger('click')

    expect(wrapper.emitted('label')).toEqual([['Before '], [null]])
  })

  it('hides the restore action entirely without the restoreRevision capability', async () => {
    const wrapper = await mountSuspended(PageHistoryDetails, { props: { ...baseProps, canRestore: false } })

    expect(wrapper.text()).not.toContain(en['revisions.restoreAction'])
  })

  describe('comparison with the editor', () => {
    const hero = (id: string, heading: string) => ({ id, type: 'hero', props: { heading } })

    async function mountDiff(snapshotBody: unknown[], editorBody: unknown[]) {
      const detail = boundaryCast<RevisionDetail>({ ...summary, snapshot: { title: 'T', body: snapshotBody } }, 'json')
      return mountSuspended(PageHistoryDetails, {
        props: {
          ...baseProps,
          canRestore: true,
          detail,
          values: { title: 'T', body: editorBody },
          fieldKeys: ['title', 'body'],
          blocksField: 'body',
        },
      })
    }

    it('reports identical content as identical', async () => {
      const wrapper = await mountDiff([hero('a', 'Hello')], [hero('a', 'Hello')])

      expect(wrapper.text()).toContain(en['revisions.diffEqual'])
      expect(wrapper.text()).not.toContain(en['revisions.diffBlockContent'])
    })

    it('does not report identical when only a block prop differs', async () => {
      const wrapper = await mountDiff([hero('a', 'Old')], [hero('a', 'New')])

      expect(wrapper.text()).not.toContain(en['revisions.diffEqual'])
      expect(wrapper.text()).toContain(en['revisions.diffBlockContent'])
      expect(wrapper.text()).toContain('Hero 1: changed (Heading)')
    })

    it('names an added, a removed and a moved block with label and position', async () => {
      const columns = { id: 'c', type: 'columns' }
      const wrapper = await mountDiff(
        [hero('a', 'A'), hero('b', 'B'), columns, hero('r', 'R')],
        [columns, hero('a', 'A'), hero('b', 'B'), hero('x', 'X')],
      )
      const items = wrapper.findAll('.history-details__blocks li').map((li) => li.text())

      expect(items).toEqual(['Columns 1: moved', 'Hero 4: added in the editor', 'Hero 4: deleted in the editor'])
    })

    it('shows only the content line when a block has no id', async () => {
      const wrapper = await mountDiff(
        [{ type: 'hero', props: { heading: 'Old' } }],
        [{ type: 'hero', props: { heading: 'New' } }],
      )

      expect(wrapper.text()).toContain(en['revisions.diffBlockContent'])
      expect(wrapper.find('.history-details__blocks').exists()).toBe(false)
    })

    it('names a block hidden or shown in the editor', async () => {
      const wrapper = await mountDiff(
        [hero('a', 'A'), { ...hero('b', 'B'), hidden: true }],
        [{ ...hero('a', 'A'), hidden: true }, hero('b', 'B')],
      )
      const items = wrapper.findAll('.history-details__blocks li').map((li) => li.text())

      expect(items).toEqual(['Hero 1: hidden in the editor', 'Hero 2: shown in the editor'])
    })

    it('merges the kinds of one block into a single line', async () => {
      const wrapper = await mountDiff([hero('a', 'A'), hero('b', 'B')], [hero('b', 'B'), hero('a', 'edited')])
      const items = wrapper.findAll('.history-details__blocks li').map((li) => li.text())

      expect(items).toEqual(['Hero 2: moved, changed (Heading)'])
    })

    it('names a changed field by its label and falls back to the humanized key', async () => {
      const detail = boundaryCast<RevisionDetail>(
        { ...summary, snapshot: { title: 'Old', slug: 'a', body: [] } },
        'json',
      )
      const wrapper = await mountSuspended(PageHistoryDetails, {
        props: {
          ...baseProps,
          canRestore: false,
          detail,
          fieldLabels: { title: 'Titel' },
          values: { title: 'New', slug: 'b', body: [] },
          fieldKeys: ['title', 'slug', 'body'],
          blocksField: 'body',
        },
      })

      expect(wrapper.text()).toContain('Changed fields: Titel, Slug')
    })

    it('shows the changed fields next to the block changes', async () => {
      const detail = boundaryCast<RevisionDetail>(
        { ...summary, snapshot: { title: 'Old', body: [hero('a', 'Old')] } },
        'json',
      )
      const wrapper = await mountSuspended(PageHistoryDetails, {
        props: {
          ...baseProps,
          canRestore: false,
          detail,
          values: { title: 'New', body: [hero('a', 'New')] },
          fieldKeys: ['title', 'body'],
          blocksField: 'body',
        },
      })

      expect(wrapper.text()).toContain('Changed fields: Title')
      expect(wrapper.text()).toContain(en['revisions.diffBlockContent'])
    })

    it('names a field one side does not have apart from the changed ones', async () => {
      const mount = async (
        snapshot: Record<string, unknown>,
        values: Record<string, unknown>,
        against: 'editor' | 'version' = 'editor',
      ) => {
        const wrapper = await mountSuspended(PageHistoryDetails, {
          props: {
            ...baseProps,
            canRestore: false,
            against,
            detail: boundaryCast<RevisionDetail>({ ...summary, snapshot }, 'json'),
            fieldLabels: { title: 'Title', accent: 'Accent' },
            values,
            fieldKeys: ['title', 'accent'],
            blocksField: '',
          },
        })
        onTestFinished(() => wrapper.unmount())
        return wrapper.text()
      }
      const later = await mount({ title: 'Old' }, { title: 'Old', accent: '#2266cc' })
      expect(later).toContain('Not in this version: Accent')
      expect(later).toContain('Apart from the following fields, identical to what the editor holds right now.')
      expect(later).not.toContain(en['revisions.diffEqual'])
      const both = await mount({ title: 'Old' }, { title: 'New', accent: '#2266cc' })
      expect(both).toContain('Changed fields: Title')
      expect(both).not.toContain('Title, Accent')
      const versions = await mount({ title: 'Old', accent: '#2266cc' }, { title: 'Old' }, 'version')
      expect(versions).toContain('Apart from the following fields, both versions hold the same content.')
      expect(versions).not.toContain(en['revisions.compareEqual'])
      expect(versions).toContain('Not in the other version: Accent')
      expect(await mount({ title: 'Old' }, { title: 'New', accent: null })).not.toContain('Accent')
    })

    it('offers the differences where a field is missing on one side only, and not where nothing differs', async () => {
      const button = async (values: Record<string, unknown>) => {
        const wrapper = await mountSuspended(PageHistoryDetails, {
          props: {
            ...baseProps,
            canRestore: false,
            detail: boundaryCast<RevisionDetail>({ ...summary, snapshot: { title: 'Old' } }, 'json'),
            values,
            fieldKeys: ['title', 'accent'],
            blocksField: '',
          },
        })
        onTestFinished(() => wrapper.unmount())
        return wrapper.findAll('button').find((entry) => entry.text() === en['revisions.showDifferences'])
      }
      expect((await button({ title: 'Old', accent: '#2266cc' }))?.attributes('disabled')).toBeUndefined()
      expect((await button({ title: 'Old', accent: null }))?.attributes('disabled')).toBeDefined()
    })

    describe('of the block aliases', () => {
      const body = [hero('a', 'A'), hero('b', 'B')]
      async function mountAliases(before: unknown, after: unknown) {
        const detail = boundaryCast<RevisionDetail>({ ...summary, snapshot: { body, blockAliases: before } }, 'json')
        const wrapper = await mountSuspended(PageHistoryDetails, {
          props: {
            ...baseProps,
            canRestore: false,
            detail,
            fieldLabels: { blockAliases: 'Block aliases' },
            values: { body, blockAliases: after },
            fieldKeys: ['body', 'blockAliases'],
            blocksField: 'body',
          },
        })
        onTestFinished(() => wrapper.unmount())
        return wrapper
      }

      it('has no line when no alias changed, however the two versions store that there is none', async () => {
        for (const after of [{}, { en: {} }]) {
          const wrapper = await mountAliases(null, after)
          expect(wrapper.text()).toContain(en['revisions.diffEqual'])
          expect(wrapper.text()).not.toContain('Block aliases')
        }
      })

      it('names each block with its old and its new alias', async () => {
        const wrapper = await mountAliases(
          { en: { a: 'Intro', b: 'Team' }, de: { b: 'Gruppe', x: 'Start' } },
          { en: { a: 'Opening' }, de: { b: 'Team', x: 'Anfang' } },
        )
        expect(wrapper.text()).toContain('Changed fields: Block aliases')
        expect(wrapper.findAll('.history-details__blocks li').map((li) => li.text())).toEqual([
          'Hero 1: alias "Intro" → "Opening"',
          'Hero 2: alias "Team" → (empty)',
          'Hero 2 in DE: alias "Gruppe" → "Team"',
          'Block in DE: alias "Start" → "Anfang"',
        ])
      })
    })

    it('does not list an empty field although the editor holds an object for it', async () => {
      const detail = boundaryCast<RevisionDetail>(
        { ...summary, snapshot: { title: 'Old', period: null, body: [] } },
        'json',
      )
      const wrapper = await mountSuspended(PageHistoryDetails, {
        props: {
          ...baseProps,
          canRestore: false,
          detail,
          values: { title: 'New', period: { from: null, to: null }, body: [] },
          emptyValues: { period: { from: null, to: null } },
          fieldKeys: ['title', 'period', 'body'],
          blocksField: 'body',
        },
      })

      expect(wrapper.text()).toContain('Changed fields: Title')
      expect(wrapper.text()).not.toContain('Period')
    })
  })
})

describe('the name of a version', () => {
  it('keeps a text that is too long and refuses to save it, with the reason', async () => {
    const wrapper = await mountSuspended(PageHistoryDetails, { props: { ...baseProps, canRestore: false } })
    const section = wrapper.get('.history-details__label')
    const input = section.get('input')
    expect(input.attributes('maxlength')).toBeUndefined()
    const save = () => wrapper.get(`button[aria-label="${en['revisions.labelSaveLabel']}"]`)
    const reason = (): unknown => wrapper.getComponent(UiDisabledHint).props('reason')
    expect(reason()).toBe(en['editor.noChangesToSave'])
    await input.setValue('x'.repeat(201))
    expect(section.get('.ui-field__counter').text()).toBe('201 / 200')
    expect(section.get('.ui-field__warning .ui-message-lines__message').text()).toBe(
      interpolate(en['validation.overLength'], { n: 201, max: 200 }),
    )
    expect(save().attributes('disabled')).toBeDefined()
    expect(reason()).toBe(en['input.textTooLong'])
    await input.setValue('x'.repeat(200))
    expect(reason()).toBeUndefined()
    await save().trigger('click')
    expect(wrapper.emitted('label')).toEqual([['x'.repeat(200)]])
    wrapper.unmount()
  })
})
